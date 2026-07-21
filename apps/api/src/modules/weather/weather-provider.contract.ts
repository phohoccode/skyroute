export const weatherProviderNames = ['OPEN_METEO'] as const;

export type WeatherProviderName = (typeof weatherProviderNames)[number];

export type WeatherCoordinate = Readonly<{
  latitude: number;
  longitude: number;
}>;

export type WeatherProviderRequest = Readonly<{
  location: WeatherCoordinate;
  targetForecastAt: string;
  correlationId?: string;
  signal?: AbortSignal;
}>;

export type WeatherPrecipitationType = 'RAIN' | 'SNOW' | 'MIXED' | 'NONE';

export type WeatherConditionCategory =
  'CLEAR' | 'CLOUDY' | 'FOG' | 'RAIN' | 'SNOW' | 'THUNDERSTORM';

export type NormalizedWeatherSnapshot = Readonly<{
  metadata: Readonly<{
    provider: WeatherProviderName;
    providerVersion: string;
    requestedLocation: WeatherCoordinate;
    representativeLocation: WeatherCoordinate;
    targetForecastAt: string;
    forecastAt: string;
    selectionOffsetMinutes: number;
    fetchedAt: string;
    expiresAt: string | null;
    sourceTimezone: 'UTC';
    requestReferenceId: string | null;
    sourceUrl: string;
    licenseUrl: string;
    attributionRequired: boolean;
  }>;
  conditions: Readonly<{
    windSpeedMetersPerSecond: number | null;
    windGustMetersPerSecond: number | null;
    windDirectionDegrees: number | null;
    precipitationAmountMillimeters: number | null;
    precipitationProbabilityPercent: number | null;
    precipitationType: WeatherPrecipitationType | null;
    temperatureCelsius: number | null;
    apparentTemperatureCelsius: number | null;
    visibilityMeters: number | null;
    pressureHectopascals: number | null;
    humidityPercent: number | null;
    cloudCoverPercent: number | null;
    condition: Readonly<{
      category: WeatherConditionCategory;
      rawCode: number;
    }> | null;
  }>;
}>;

export type WeatherProviderCapabilities = Readonly<{
  maxForecastHorizonHours: number;
  temporalResolutionMinutes: number;
  spatialResolutionDescription: string | null;
  supportsCurrentWeather: boolean;
  supportsHistoricalWeather: boolean;
  fields: readonly string[];
  attributionRequired: boolean;
}>;

export interface WeatherProvider {
  readonly name: WeatherProviderName;
  readonly capabilities: WeatherProviderCapabilities;
  fetchForecast(request: WeatherProviderRequest): Promise<NormalizedWeatherSnapshot>;
}

export function freezeWeatherSnapshot(snapshot: {
  metadata: NormalizedWeatherSnapshot['metadata'];
  conditions: NormalizedWeatherSnapshot['conditions'];
}): NormalizedWeatherSnapshot {
  return Object.freeze({
    metadata: Object.freeze({
      ...snapshot.metadata,
      requestedLocation: Object.freeze({ ...snapshot.metadata.requestedLocation }),
      representativeLocation: Object.freeze({ ...snapshot.metadata.representativeLocation }),
    }),
    conditions: Object.freeze({
      ...snapshot.conditions,
      ...(snapshot.conditions.condition === null
        ? {}
        : { condition: Object.freeze({ ...snapshot.conditions.condition }) }),
    }),
  });
}
