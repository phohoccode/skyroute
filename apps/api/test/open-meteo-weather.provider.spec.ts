import type { ConfigType } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';

import type { weatherConfig } from '@api/config/weather.config';
import {
  OpenMeteoWeatherProvider,
  type WeatherFetch,
} from '@api/modules/weather/open-meteo-weather.provider';
import { WeatherProviderError } from '@api/modules/weather/weather-provider.error';

const now = new Date('2030-01-01T09:30:00.000Z');
const targetForecastAt = '2030-01-01T10:30:00.000Z';
const config = {
  apiBaseUrl: 'http://weather.fixture.test/v1/forecast',
  cacheTtlSeconds: 900,
  fetchConcurrency: 2,
  maxSamplePoints: 6,
  provider: 'OPEN_METEO',
  requestTimeoutMs: 20,
} as ConfigType<typeof weatherConfig>;

function response(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: { 'content-type': 'application/json', ...init.headers },
  });
}

function fixture(overrides: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    latitude: 10.76,
    longitude: 106.66,
    timezone: 'GMT',
    hourly: {
      time: ['2030-01-01T10:00', '2030-01-01T11:00'],
      temperature_2m: [28, 29],
      apparent_temperature: [30, 31],
      precipitation: [1.5, 0],
      precipitation_probability: [70, 10],
      rain: [1.5, 0],
      snowfall: [0, 0],
      weather_code: [61, 1],
      pressure_msl: [1008, 1009],
      relative_humidity_2m: [85, 75],
      cloud_cover: [80, 20],
      visibility: [8000, 10000],
      wind_speed_10m: [8, 6],
      wind_direction_10m: [360, 180],
      wind_gusts_10m: [12, 9],
      ...overrides,
    },
  };
}

function createProvider(
  weatherFetch: WeatherFetch,
  clock = { now: () => now },
): OpenMeteoWeatherProvider {
  return new OpenMeteoWeatherProvider(config, weatherFetch, clock);
}

describe('OpenMeteoWeatherProvider', () => {
  it('requests a UTC metric hourly forecast and normalizes the nearest record', async () => {
    const weatherFetch = vi.fn<WeatherFetch>().mockResolvedValue(response(fixture()));
    const provider = createProvider(weatherFetch);

    const snapshot = await provider.fetchForecast({
      correlationId: 'correlation-123',
      location: { latitude: 10.75, longitude: 106.65 },
      targetForecastAt,
    });

    const url = weatherFetch.mock.calls[0]?.[0];
    expect(url?.searchParams.get('timezone')).toBe('GMT');
    expect(url?.searchParams.get('wind_speed_unit')).toBe('ms');
    expect(url?.searchParams.get('temperature_unit')).toBe('celsius');
    expect(url?.searchParams.get('precipitation_unit')).toBe('mm');
    expect(url?.searchParams.get('hourly')).toContain('wind_speed_10m');
    expect(snapshot.metadata.targetForecastAt).toBe(targetForecastAt);
    expect(snapshot.metadata.forecastAt).toBe('2030-01-01T10:00:00.000Z');
    expect(snapshot.metadata.selectionOffsetMinutes).toBe(-30);
    expect(snapshot.metadata.requestReferenceId).toBe('correlation-123');
    expect(snapshot.conditions).toMatchObject({
      precipitationAmountMillimeters: 1.5,
      precipitationProbabilityPercent: 70,
      precipitationType: 'RAIN',
      temperatureCelsius: 28,
      visibilityMeters: 8000,
      windDirectionDegrees: 0,
      windSpeedMetersPerSecond: 8,
    });
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.metadata)).toBe(true);
  });

  it('uses a deterministic earliest input record for duplicate timestamps in unsorted data', async () => {
    const data = fixture();
    const hourly = data.hourly as Record<string, unknown>;

    for (const [field, values] of Object.entries(hourly)) {
      if (Array.isArray(values)) {
        hourly[field] =
          field === 'time'
            ? ['2030-01-01T11:00', '2030-01-01T10:00', '2030-01-01T10:00']
            : [values[1], values[0], values[0]];
      }
    }
    hourly.temperature_2m = [31, 30, 28];

    const provider = createProvider(() => Promise.resolve(response(data)));

    const snapshot = await provider.fetchForecast({
      location: { latitude: 10.75, longitude: 106.65 },
      targetForecastAt: '2030-01-01T10:00:00.000Z',
    });

    expect(snapshot.conditions.temperatureCelsius).toBe(30);
  });

  it('accepts a departure earlier in the current forecast hour', async () => {
    const data = fixture();
    const hourly = data.hourly as Record<string, unknown>;
    hourly.time = ['2030-01-01T09:00', '2030-01-01T10:00'];
    const provider = createProvider(() => Promise.resolve(response(data)));

    const snapshot = await provider.fetchForecast({
      location: { latitude: 10.75, longitude: 106.65 },
      targetForecastAt: '2030-01-01T09:15:00.000Z',
    });

    expect(snapshot.metadata.forecastAt).toBe('2030-01-01T09:00:00.000Z');
    expect(snapshot.metadata.selectionOffsetMinutes).toBe(-15);
  });

  it('preserves unavailable optional weather fields as null rather than fabricated zero values', async () => {
    const provider = createProvider(() =>
      Promise.resolve(
        response(
          fixture({
            apparent_temperature: undefined,
            cloud_cover: undefined,
            precipitation: undefined,
            precipitation_probability: undefined,
            pressure_msl: undefined,
            visibility: undefined,
            wind_gusts_10m: undefined,
          }),
        ),
      ),
    );

    const snapshot = await provider.fetchForecast({
      location: { latitude: 10.75, longitude: 106.65 },
      targetForecastAt,
    });

    expect(snapshot.conditions.apparentTemperatureCelsius).toBeNull();
    expect(snapshot.conditions.cloudCoverPercent).toBeNull();
    expect(snapshot.conditions.precipitationAmountMillimeters).toBeNull();
    expect(snapshot.conditions.visibilityMeters).toBeNull();
    expect(snapshot.conditions.windGustMetersPerSecond).toBeNull();
  });

  it('rejects an invalid coordinate and unsupported past or out-of-horizon forecast times', async () => {
    const provider = createProvider(() => Promise.resolve(response(fixture())));

    await expect(
      provider.fetchForecast({
        location: { latitude: 91, longitude: 106.65 },
        targetForecastAt,
      }),
    ).rejects.toMatchObject({ code: 'WEATHER_PROVIDER_REQUEST_INVALID' });
    await expect(
      provider.fetchForecast({
        location: { latitude: 10.75, longitude: 106.65 },
        targetForecastAt: '2030-01-01T08:59:00.000Z',
      }),
    ).rejects.toMatchObject({ code: 'WEATHER_FORECAST_TIME_UNSUPPORTED' });
    await expect(
      provider.fetchForecast({
        location: { latitude: 10.75, longitude: 106.65 },
        targetForecastAt: '2030-01-18T09:31:00.000Z',
      }),
    ).rejects.toMatchObject({ code: 'WEATHER_FORECAST_TIME_UNSUPPORTED' });
  });

  it('maps provider status, malformed data, timeout, and oversized content to safe typed errors', async () => {
    const rateLimited = createProvider(() =>
      Promise.resolve(
        response(
          { error: true },
          { headers: { 'content-type': 'application/json', 'retry-after': '45' }, status: 429 },
        ),
      ),
    );
    await expect(
      rateLimited.fetchForecast({ location: { latitude: 10, longitude: 106 }, targetForecastAt }),
    ).rejects.toMatchObject({
      code: 'WEATHER_PROVIDER_RATE_LIMITED',
      retryAfterSeconds: 45,
      retryable: true,
      statusCode: 429,
    });

    const malformed = createProvider(() =>
      Promise.resolve(
        new Response('{not-json', { headers: { 'content-type': 'application/json' } }),
      ),
    );
    await expect(
      malformed.fetchForecast({ location: { latitude: 10, longitude: 106 }, targetForecastAt }),
    ).rejects.toMatchObject({ code: 'WEATHER_PROVIDER_RESPONSE_INVALID' });

    const oversized = createProvider(() =>
      Promise.resolve(
        response(
          {},
          { headers: { 'content-length': '1000001', 'content-type': 'application/json' } },
        ),
      ),
    );
    await expect(
      oversized.fetchForecast({ location: { latitude: 10, longitude: 106 }, targetForecastAt }),
    ).rejects.toMatchObject({ code: 'WEATHER_PROVIDER_RESPONSE_INVALID' });

    const timeout = createProvider(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('request aborted')));
        }),
      { now: () => now },
    );
    await expect(
      timeout.fetchForecast({ location: { latitude: 10, longitude: 106 }, targetForecastAt }),
    ).rejects.toMatchObject({ code: 'WEATHER_PROVIDER_TIMEOUT', retryable: true });
  });

  it('rejects source units that conflict with the requested metric contract', async () => {
    const data = fixture();
    data.hourly_units = { wind_speed_10m: 'km/h' };
    const provider = createProvider(() => Promise.resolve(response(data)));

    await expect(
      provider.fetchForecast({ location: { latitude: 10, longitude: 106 }, targetForecastAt }),
    ).rejects.toMatchObject({ code: 'WEATHER_PROVIDER_RESPONSE_INVALID' });
  });

  it('does not expose provider response content or configuration values in its errors', async () => {
    const provider = createProvider(() =>
      Promise.reject(new Error('api_key=weather-secret-value raw provider response')),
    );

    await expect(
      provider.fetchForecast({ location: { latitude: 10, longitude: 106 }, targetForecastAt }),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(WeatherProviderError);
      expect((error as WeatherProviderError).message).not.toContain('weather-secret-value');

      return true;
    });
  });
});
