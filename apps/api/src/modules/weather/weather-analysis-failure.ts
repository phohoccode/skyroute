export const weatherCoverageFailureCodes = [
  'WEATHER_PROVIDER_TEMPORARY_UNAVAILABLE',
  'WEATHER_FORECAST_WINDOW_UNAVAILABLE',
  'WEATHER_ROUTE_COVERAGE_INCOMPLETE',
  'WEATHER_RESPONSE_INVALID',
] as const;

export type WeatherCoverageFailureCode = (typeof weatherCoverageFailureCodes)[number];

export type WeatherCoverageFailure = Readonly<{
  code: WeatherCoverageFailureCode;
  retryable: boolean;
}>;

const transientCodes = new Set([
  'WEATHER_FORECAST_FETCH_FAILED',
  'WEATHER_PROVIDER_RATE_LIMITED',
  'WEATHER_PROVIDER_TIMEOUT',
  'WEATHER_PROVIDER_UNAVAILABLE',
]);

const forecastWindowCodes = new Set([
  'WEATHER_FORECAST_TIME_UNSUPPORTED',
  'WEATHER_FORECAST_UNAVAILABLE',
]);

const invalidResponseCodes = new Set([
  'WEATHER_PROVIDER_CONFIGURATION_INVALID',
  'WEATHER_PROVIDER_REQUEST_INVALID',
  'WEATHER_PROVIDER_RESPONSE_INVALID',
]);

export function classifyWeatherCoverageFailure(
  errorCodes: readonly (string | null)[],
): WeatherCoverageFailure {
  const codes = errorCodes.filter((code): code is string => code !== null);

  if (codes.some((code) => invalidResponseCodes.has(code))) {
    return { code: 'WEATHER_RESPONSE_INVALID', retryable: false };
  }
  if (
    codes.length > 0 &&
    codes.length === errorCodes.length &&
    codes.every((code) => forecastWindowCodes.has(code))
  ) {
    return { code: 'WEATHER_FORECAST_WINDOW_UNAVAILABLE', retryable: false };
  }
  if (
    codes.length > 0 &&
    codes.length === errorCodes.length &&
    codes.every((code) => transientCodes.has(code))
  ) {
    return { code: 'WEATHER_PROVIDER_TEMPORARY_UNAVAILABLE', retryable: true };
  }

  return { code: 'WEATHER_ROUTE_COVERAGE_INCOMPLETE', retryable: false };
}
