import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export const weatherConfig = registerAs('weather', () => {
  const environment = parseApplicationEnvironment(process.env);

  return {
    provider: environment.WEATHER_PROVIDER,
    apiBaseUrl: environment.WEATHER_API_BASE_URL,
    cacheTtlSeconds: environment.WEATHER_CACHE_TTL_SECONDS,
    maxStaleAgeSeconds: environment.WEATHER_MAX_STALE_AGE_SECONDS,
    minSampleCoverageRatio: environment.WEATHER_MIN_SAMPLE_COVERAGE_RATIO,
    windWarningRatio: environment.WEATHER_WIND_WARNING_RATIO,
    precipitationWarningMillimeters: environment.WEATHER_PRECIPITATION_WARNING_MM,
    precipitationWarningProbabilityPercent:
      environment.WEATHER_PRECIPITATION_WARNING_PROBABILITY_PERCENT,
    lowVisibilityWarningMeters: environment.WEATHER_LOW_VISIBILITY_WARNING_METERS,
    fetchConcurrency: environment.WEATHER_FETCH_CONCURRENCY,
    maxSamplePoints: environment.WEATHER_MAX_SAMPLE_POINTS,
    requestTimeoutMs: environment.WEATHER_REQUEST_TIMEOUT_MS,
  } as const;
});
