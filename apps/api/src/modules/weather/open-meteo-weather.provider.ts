import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService, type ConfigType } from '@nestjs/config';
import { z } from 'zod';

import { weatherConfig } from '@api/config/weather.config';
import {
  ProviderExecutionService,
  ProviderExecutionTimeoutError,
} from '@api/common/operations/provider-execution.service';

import {
  freezeWeatherSnapshot,
  type NormalizedWeatherSnapshot,
  type WeatherConditionCategory,
  type WeatherCoordinate,
  type WeatherPrecipitationType,
  type WeatherProvider,
  type WeatherProviderCapabilities,
  type WeatherProviderRequest,
} from './weather-provider.contract';
import { WeatherProviderError } from './weather-provider.error';
import { validateWeatherProviderRequest } from './weather-request.validation';

const openMeteoHourlyFields = [
  'temperature_2m',
  'apparent_temperature',
  'precipitation',
  'precipitation_probability',
  'rain',
  'snowfall',
  'weather_code',
  'pressure_msl',
  'relative_humidity_2m',
  'cloud_cover',
  'visibility',
  'wind_speed_10m',
  'wind_direction_10m',
  'wind_gusts_10m',
] as const;

const responseLimitBytes = 1_000_000;
const maxForecastHorizonHours = 16 * 24;
const hourlyResolutionMinutes = 60;
const hourlyResolutionMilliseconds = hourlyResolutionMinutes * 60_000;

const weatherValueArraySchema = z.array(z.number().finite().nullable());
const openMeteoResponseSchema = z.object({
  latitude: z.number().finite().optional(),
  longitude: z.number().finite().optional(),
  timezone: z.string().optional(),
  hourly_units: z
    .object({
      apparent_temperature: z.string().optional(),
      cloud_cover: z.string().optional(),
      precipitation: z.string().optional(),
      precipitation_probability: z.string().optional(),
      pressure_msl: z.string().optional(),
      relative_humidity_2m: z.string().optional(),
      temperature_2m: z.string().optional(),
      visibility: z.string().optional(),
      wind_direction_10m: z.string().optional(),
      wind_gusts_10m: z.string().optional(),
      wind_speed_10m: z.string().optional(),
    })
    .optional(),
  hourly: z.object({
    time: z.array(z.string().min(1)).min(1),
    temperature_2m: weatherValueArraySchema.optional(),
    apparent_temperature: weatherValueArraySchema.optional(),
    precipitation: weatherValueArraySchema.optional(),
    precipitation_probability: weatherValueArraySchema.optional(),
    rain: weatherValueArraySchema.optional(),
    snowfall: weatherValueArraySchema.optional(),
    weather_code: weatherValueArraySchema.optional(),
    pressure_msl: weatherValueArraySchema.optional(),
    relative_humidity_2m: weatherValueArraySchema.optional(),
    cloud_cover: weatherValueArraySchema.optional(),
    visibility: weatherValueArraySchema.optional(),
    wind_speed_10m: weatherValueArraySchema.optional(),
    wind_direction_10m: weatherValueArraySchema.optional(),
    wind_gusts_10m: weatherValueArraySchema.optional(),
  }),
});

type OpenMeteoResponse = z.infer<typeof openMeteoResponseSchema>;
type HourlyValues = OpenMeteoResponse['hourly'];

export type WeatherFetch = (input: URL, init?: RequestInit) => Promise<Response>;
type WeatherClock = Readonly<{ now: () => Date }>;

export const WEATHER_FETCH = Symbol('WEATHER_FETCH');
export const WEATHER_CLOCK = Symbol('WEATHER_CLOCK');

const weatherClock: WeatherClock = { now: () => new Date() };

const wmoCategories: Readonly<Record<number, WeatherConditionCategory>> = {
  0: 'CLEAR',
  1: 'CLEAR',
  2: 'CLOUDY',
  3: 'CLOUDY',
  45: 'FOG',
  48: 'FOG',
  51: 'RAIN',
  53: 'RAIN',
  55: 'RAIN',
  56: 'RAIN',
  57: 'RAIN',
  61: 'RAIN',
  63: 'RAIN',
  65: 'RAIN',
  66: 'RAIN',
  67: 'RAIN',
  71: 'SNOW',
  73: 'SNOW',
  75: 'SNOW',
  77: 'SNOW',
  80: 'RAIN',
  81: 'RAIN',
  82: 'RAIN',
  85: 'SNOW',
  86: 'SNOW',
  95: 'THUNDERSTORM',
  96: 'THUNDERSTORM',
  99: 'THUNDERSTORM',
};

function parseRetryAfter(response: Response): number | undefined {
  const value = response.headers.get('retry-after');
  if (value === null || !/^\d+$/.test(value)) return undefined;

  const seconds = Number(value);

  return Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : undefined;
}

function parseHourlyTimestamp(value: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d{1,3})?Z?$/.test(value)) {
    return undefined;
  }

  const date = new Date(value.endsWith('Z') ? value : `${value}Z`);

  return Number.isFinite(date.getTime()) ? date : undefined;
}

function readValue(values: readonly (number | null)[] | undefined, index: number): number | null {
  return values?.[index] ?? null;
}

function ensureRange(value: number | null, minimum: number, maximum: number): number | null {
  if (value === null) return null;
  if (value < minimum || value > maximum) {
    throw new WeatherProviderError('WEATHER_PROVIDER_RESPONSE_INVALID', { provider: 'OPEN_METEO' });
  }

  return value;
}

function ensureNonNegative(value: number | null): number | null {
  return ensureRange(value, 0, Number.MAX_SAFE_INTEGER);
}

function getCondition(
  rawCode: number | null,
): NormalizedWeatherSnapshot['conditions']['condition'] {
  if (rawCode === null) return null;
  if (!Number.isInteger(rawCode) || wmoCategories[rawCode] === undefined) {
    throw new WeatherProviderError('WEATHER_PROVIDER_RESPONSE_INVALID', { provider: 'OPEN_METEO' });
  }

  return { category: wmoCategories[rawCode], rawCode };
}

function getPrecipitationType(
  rain: number | null,
  snowfall: number | null,
  condition: NormalizedWeatherSnapshot['conditions']['condition'],
): WeatherPrecipitationType | null {
  if (rain === null && snowfall === null && condition === null) return null;
  if ((rain ?? 0) > 0 && (snowfall ?? 0) > 0) return 'MIXED';
  if ((snowfall ?? 0) > 0 || condition?.category === 'SNOW') return 'SNOW';
  if ((rain ?? 0) > 0 || condition?.category === 'RAIN') return 'RAIN';

  return 'NONE';
}

function ensureArrayLengths(hourly: HourlyValues): void {
  for (const values of Object.values(hourly)) {
    if (Array.isArray(values) && values.length !== hourly.time.length) {
      throw new WeatherProviderError('WEATHER_PROVIDER_RESPONSE_INVALID', {
        provider: 'OPEN_METEO',
      });
    }
  }
}

function validateUnits(response: OpenMeteoResponse): void {
  const units = response.hourly_units;
  if (units === undefined) return;

  const expectedUnits = {
    apparent_temperature: '°C',
    cloud_cover: '%',
    precipitation: 'mm',
    precipitation_probability: '%',
    pressure_msl: 'hPa',
    relative_humidity_2m: '%',
    temperature_2m: '°C',
    visibility: 'm',
    wind_direction_10m: '°',
    wind_gusts_10m: 'm/s',
    wind_speed_10m: 'm/s',
  } as const;

  for (const [field, expected] of Object.entries(expectedUnits)) {
    const unit = units[field as keyof typeof units];
    if (unit !== undefined && unit !== expected) {
      throw new WeatherProviderError('WEATHER_PROVIDER_RESPONSE_INVALID', {
        provider: 'OPEN_METEO',
      });
    }
  }
}

function selectHourlyIndex(hourly: HourlyValues, targetForecastAt: Date): number {
  const records = hourly.time
    .map((timestamp, index) => ({ date: parseHourlyTimestamp(timestamp), index }))
    .map((record) => {
      if (record.date === undefined) {
        throw new WeatherProviderError('WEATHER_PROVIDER_RESPONSE_INVALID', {
          provider: 'OPEN_METEO',
        });
      }

      return record as Readonly<{ date: Date; index: number }>;
    })
    .sort((left, right) => left.date.getTime() - right.date.getTime() || left.index - right.index);
  const targetMilliseconds = targetForecastAt.getTime();
  const first = records[0];
  const last = records.at(-1);

  if (
    first === undefined ||
    last === undefined ||
    targetMilliseconds < first.date.getTime() ||
    targetMilliseconds > last.date.getTime()
  ) {
    throw new WeatherProviderError('WEATHER_FORECAST_UNAVAILABLE', { provider: 'OPEN_METEO' });
  }

  const selected = records.reduce((best, candidate) => {
    const bestDistance = Math.abs(best.date.getTime() - targetMilliseconds);
    const candidateDistance = Math.abs(candidate.date.getTime() - targetMilliseconds);

    return candidateDistance < bestDistance ? candidate : best;
  });

  if (Math.abs(selected.date.getTime() - targetMilliseconds) > hourlyResolutionMinutes * 60_000) {
    throw new WeatherProviderError('WEATHER_FORECAST_UNAVAILABLE', { provider: 'OPEN_METEO' });
  }

  return selected.index;
}

function getRepresentativeLocation(
  response: OpenMeteoResponse,
  requestedLocation: WeatherCoordinate,
): WeatherCoordinate {
  const latitude = response.latitude ?? requestedLocation.latitude;
  const longitude = response.longitude ?? requestedLocation.longitude;

  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw new WeatherProviderError('WEATHER_PROVIDER_RESPONSE_INVALID', { provider: 'OPEN_METEO' });
  }

  return { latitude, longitude };
}

@Injectable()
export class OpenMeteoWeatherProvider implements WeatherProvider {
  public readonly name = 'OPEN_METEO' as const;
  public readonly capabilities: WeatherProviderCapabilities = Object.freeze({
    maxForecastHorizonHours,
    temporalResolutionMinutes: hourlyResolutionMinutes,
    spatialResolutionDescription: null,
    supportsCurrentWeather: true,
    supportsHistoricalWeather: false,
    fields: Object.freeze([...openMeteoHourlyFields]),
    attributionRequired: true,
  });

  public constructor(
    @Inject(weatherConfig.KEY)
    private readonly config: ConfigType<typeof weatherConfig>,
    @Inject(WEATHER_FETCH) private readonly weatherFetch: WeatherFetch,
    @Inject(WEATHER_CLOCK) private readonly clock: WeatherClock = weatherClock,
    @Optional() private readonly execution?: ProviderExecutionService,
    @Optional() private readonly nestConfig?: ConfigService,
  ) {}

  public async fetchForecast(request: WeatherProviderRequest): Promise<NormalizedWeatherSnapshot> {
    const validated = validateWeatherProviderRequest(request);
    const fetchedAt = this.clock.now();
    const targetTime = validated.targetForecastAt.getTime();
    const fetchedAtTime = fetchedAt.getTime();

    const currentForecastHourStart = fetchedAtTime - (fetchedAtTime % hourlyResolutionMilliseconds);
    if (targetTime < currentForecastHourStart) {
      throw new WeatherProviderError('WEATHER_FORECAST_TIME_UNSUPPORTED', { provider: this.name });
    }

    if (targetTime > fetchedAtTime + maxForecastHorizonHours * 60 * 60_000) {
      throw new WeatherProviderError('WEATHER_FORECAST_TIME_UNSUPPORTED', { provider: this.name });
    }

    const retryPolicy = this.nestConfig?.get<
      Readonly<{
        baseDelayMs: number;
        maxAttempts: number;
        maxDelayMs: number;
        totalBudgetMs: number;
      }>
    >('runtimeOperations.provider') ?? {
      baseDelayMs: 250,
      maxAttempts: 3,
      maxDelayMs: 2_000,
      totalBudgetMs: 15_000,
    };
    const data = await (this.execution ?? new ProviderExecutionService())
      .execute(
        {
          baseDelayMs: retryPolicy.baseDelayMs,
          maxAttempts:
            this.execution === undefined && this.nestConfig === undefined
              ? 1
              : retryPolicy.maxAttempts,
          maxDelayMs: retryPolicy.maxDelayMs,
          operation: 'forecast',
          provider: this.name,
          timeoutMs: this.config.requestTimeoutMs,
          totalBudgetMs: retryPolicy.totalBudgetMs,
        },
        async (signal) => {
          const response = await this.requestForecast(
            validated.location,
            validated.targetForecastAt,
            signal,
          );
          const payload = await this.parseResponse(response);
          validateUnits(payload);
          ensureArrayLengths(payload.hourly);
          return payload;
        },
        (error) =>
          error instanceof WeatherProviderError
            ? {
                code: error.code,
                retryAfterMs:
                  error.retryAfterSeconds === undefined
                    ? undefined
                    : error.retryAfterSeconds * 1_000,
                retryable: error.retryable,
              }
            : {
                code:
                  error instanceof ProviderExecutionTimeoutError
                    ? 'WEATHER_PROVIDER_TIMEOUT'
                    : 'WEATHER_PROVIDER_UNAVAILABLE',
                retryable: true,
              },
        validated.signal,
      )
      .catch((error: unknown) => {
        if (error instanceof ProviderExecutionTimeoutError) {
          throw new WeatherProviderError('WEATHER_PROVIDER_TIMEOUT', {
            cause: error,
            provider: this.name,
          });
        }
        throw error;
      });
    const selectedIndex = selectHourlyIndex(data.hourly, validated.targetForecastAt);
    const forecastAt = parseHourlyTimestamp(data.hourly.time[selectedIndex] ?? '');

    if (forecastAt === undefined) {
      throw new WeatherProviderError('WEATHER_PROVIDER_RESPONSE_INVALID', { provider: this.name });
    }

    const condition = getCondition(readValue(data.hourly.weather_code, selectedIndex));
    const rain = ensureNonNegative(readValue(data.hourly.rain, selectedIndex));
    const snowfall = ensureNonNegative(readValue(data.hourly.snowfall, selectedIndex));

    return freezeWeatherSnapshot({
      metadata: {
        provider: this.name,
        providerVersion: 'forecast-api-v1',
        requestedLocation: validated.location,
        representativeLocation: getRepresentativeLocation(data, validated.location),
        targetForecastAt: validated.targetForecastAt.toISOString(),
        forecastAt: forecastAt.toISOString(),
        selectionOffsetMinutes: Math.round((forecastAt.getTime() - targetTime) / 60_000),
        fetchedAt: fetchedAt.toISOString(),
        expiresAt: null,
        sourceTimezone: 'UTC',
        requestReferenceId: validated.correlationId ?? null,
        sourceUrl: 'https://open-meteo.com/',
        licenseUrl: 'https://open-meteo.com/en/license',
        attributionRequired: true,
      },
      conditions: {
        windSpeedMetersPerSecond: ensureNonNegative(
          readValue(data.hourly.wind_speed_10m, selectedIndex),
        ),
        windGustMetersPerSecond: ensureNonNegative(
          readValue(data.hourly.wind_gusts_10m, selectedIndex),
        ),
        windDirectionDegrees: (() => {
          const direction = ensureRange(
            readValue(data.hourly.wind_direction_10m, selectedIndex),
            0,
            360,
          );

          return direction === 360 ? 0 : direction;
        })(),
        precipitationAmountMillimeters: ensureNonNegative(
          readValue(data.hourly.precipitation, selectedIndex),
        ),
        precipitationProbabilityPercent: ensureRange(
          readValue(data.hourly.precipitation_probability, selectedIndex),
          0,
          100,
        ),
        precipitationType: getPrecipitationType(rain, snowfall, condition),
        temperatureCelsius: readValue(data.hourly.temperature_2m, selectedIndex),
        apparentTemperatureCelsius: readValue(data.hourly.apparent_temperature, selectedIndex),
        visibilityMeters: ensureNonNegative(readValue(data.hourly.visibility, selectedIndex)),
        pressureHectopascals: ensureNonNegative(readValue(data.hourly.pressure_msl, selectedIndex)),
        humidityPercent: ensureRange(
          readValue(data.hourly.relative_humidity_2m, selectedIndex),
          0,
          100,
        ),
        cloudCoverPercent: ensureRange(readValue(data.hourly.cloud_cover, selectedIndex), 0, 100),
        condition,
      },
    });
  }

  private async requestForecast(
    location: WeatherCoordinate,
    targetForecastAt: Date,
    callerSignal: AbortSignal | undefined,
  ): Promise<Response> {
    const url = new URL(this.config.apiBaseUrl);
    const forecastDays = Math.min(
      maxForecastHorizonHours / 24,
      Math.max(
        1,
        Math.ceil((targetForecastAt.getTime() - this.clock.now().getTime()) / 86_400_000) + 1,
      ),
    );
    url.searchParams.set('latitude', String(location.latitude));
    url.searchParams.set('longitude', String(location.longitude));
    url.searchParams.set('hourly', openMeteoHourlyFields.join(','));
    url.searchParams.set('forecast_days', String(forecastDays));
    url.searchParams.set('timezone', 'GMT');
    url.searchParams.set('temperature_unit', 'celsius');
    url.searchParams.set('wind_speed_unit', 'ms');
    url.searchParams.set('precipitation_unit', 'mm');

    const controller = new AbortController();
    let timedOut = false;
    const abortCallerRequest = (): void => controller.abort();
    callerSignal?.addEventListener('abort', abortCallerRequest, { once: true });
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.config.requestTimeoutMs);

    try {
      const response = await this.weatherFetch(url, {
        headers: { accept: 'application/json' },
        signal: controller.signal,
      });

      if (response.status === 429) {
        throw new WeatherProviderError('WEATHER_PROVIDER_RATE_LIMITED', {
          provider: this.name,
          retryAfterSeconds: parseRetryAfter(response),
          statusCode: response.status,
        });
      }
      if (response.status === 401 || response.status === 403) {
        throw new WeatherProviderError('WEATHER_PROVIDER_CONFIGURATION_INVALID', {
          provider: this.name,
          statusCode: response.status,
        });
      }
      if (response.status >= 500) {
        throw new WeatherProviderError('WEATHER_PROVIDER_UNAVAILABLE', {
          provider: this.name,
          statusCode: response.status,
        });
      }
      if (!response.ok) {
        throw new WeatherProviderError('WEATHER_FORECAST_UNAVAILABLE', {
          provider: this.name,
          statusCode: response.status,
        });
      }

      return response;
    } catch (error: unknown) {
      if (error instanceof WeatherProviderError) throw error;
      if (timedOut) {
        throw new WeatherProviderError('WEATHER_PROVIDER_TIMEOUT', {
          cause: error,
          provider: this.name,
        });
      }

      throw new WeatherProviderError('WEATHER_PROVIDER_UNAVAILABLE', {
        cause: error,
        provider: this.name,
      });
    } finally {
      clearTimeout(timeout);
      callerSignal?.removeEventListener('abort', abortCallerRequest);
    }
  }

  private async parseResponse(response: Response): Promise<OpenMeteoResponse> {
    const contentLength = response.headers.get('content-length');

    if (contentLength !== null && Number(contentLength) > responseLimitBytes) {
      throw new WeatherProviderError('WEATHER_PROVIDER_RESPONSE_INVALID', { provider: this.name });
    }
    if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
      throw new WeatherProviderError('WEATHER_PROVIDER_RESPONSE_INVALID', { provider: this.name });
    }

    let parsedJson: unknown;
    try {
      const body = await response.text();
      if (Buffer.byteLength(body, 'utf8') > responseLimitBytes) {
        throw new WeatherProviderError('WEATHER_PROVIDER_RESPONSE_INVALID', {
          provider: this.name,
        });
      }
      parsedJson = JSON.parse(body) as unknown;
    } catch (error: unknown) {
      if (error instanceof WeatherProviderError) throw error;
      throw new WeatherProviderError('WEATHER_PROVIDER_RESPONSE_INVALID', {
        cause: error,
        provider: this.name,
      });
    }

    const result = openMeteoResponseSchema.safeParse(parsedJson);
    if (!result.success) {
      throw new WeatherProviderError('WEATHER_PROVIDER_RESPONSE_INVALID', { provider: this.name });
    }

    return result.data;
  }
}

export const defaultWeatherFetch: WeatherFetch = (input, init) => fetch(input, init);
export const defaultWeatherClock = weatherClock;
