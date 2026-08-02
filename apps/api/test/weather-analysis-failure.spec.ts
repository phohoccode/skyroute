import { describe, expect, it } from 'vitest';

import { classifyWeatherCoverageFailure } from '@api/modules/weather/weather-analysis-failure';

describe('weather analysis failure taxonomy', () => {
  it.each([
    'WEATHER_PROVIDER_UNAVAILABLE',
    'WEATHER_PROVIDER_TIMEOUT',
    'WEATHER_PROVIDER_RATE_LIMITED',
    'WEATHER_FORECAST_FETCH_FAILED',
  ])('classifies %s as a retryable temporary provider failure', (code) => {
    expect(classifyWeatherCoverageFailure([code])).toEqual({
      code: 'WEATHER_PROVIDER_TEMPORARY_UNAVAILABLE',
      retryable: true,
    });
  });

  it('classifies unsupported forecast samples as a time-window failure', () => {
    expect(
      classifyWeatherCoverageFailure([
        'WEATHER_FORECAST_TIME_UNSUPPORTED',
        'WEATHER_FORECAST_UNAVAILABLE',
      ]),
    ).toEqual({ code: 'WEATHER_FORECAST_WINDOW_UNAVAILABLE', retryable: false });
  });

  it('classifies invalid provider data without exposing its response', () => {
    expect(classifyWeatherCoverageFailure(['WEATHER_PROVIDER_RESPONSE_INVALID'])).toEqual({
      code: 'WEATHER_RESPONSE_INVALID',
      retryable: false,
    });
  });

  it('uses route coverage for mixed or missing sample failures', () => {
    expect(classifyWeatherCoverageFailure([null])).toEqual({
      code: 'WEATHER_ROUTE_COVERAGE_INCOMPLETE',
      retryable: false,
    });
    expect(
      classifyWeatherCoverageFailure([
        'WEATHER_PROVIDER_TIMEOUT',
        'WEATHER_FORECAST_TIME_UNSUPPORTED',
      ]),
    ).toEqual({ code: 'WEATHER_ROUTE_COVERAGE_INCOMPLETE', retryable: false });
  });
});
