import { describe, expect, it } from 'vitest';

import { weatherCacheKey } from '@api/modules/weather/weather-cache.service';

const request = (targetForecastAt: string, latitude = 10.762612, longitude = 106.660198) => ({
  location: { latitude, longitude },
  targetForecastAt,
});

describe('weatherCacheKey', () => {
  it('normalizes location and target hour without including request identity or secrets', () => {
    const first = weatherCacheKey(
      'OPEN_METEO',
      'forecast-api-v1',
      request('2030-01-01T10:05:00.000Z'),
    );
    const sameHour = weatherCacheKey(
      'OPEN_METEO',
      'forecast-api-v1',
      request('2030-01-01T10:55:00.000Z', 10.762649, 106.660151),
    );

    expect(first).toBe(sameHour);
    expect(first).not.toMatch(/token|secret|owner|analysis/i);
    expect(
      weatherCacheKey('OPEN_METEO', 'forecast-api-v2', request('2030-01-01T10:05:00.000Z')),
    ).not.toBe(first);
    expect(
      weatherCacheKey('OTHER', 'forecast-api-v1', request('2030-01-01T10:05:00.000Z')),
    ).not.toBe(first);
    expect(
      weatherCacheKey('OPEN_METEO', 'forecast-api-v1', request('2030-01-01T11:00:00.000Z')),
    ).not.toBe(first);
  });
});
