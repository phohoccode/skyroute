import { describe, expect, it } from 'vitest';

import { WeatherSampleStatus } from '../src/modules/analyses/entities/analysis-weather-snapshot.entity';
import { calculateWeatherConfidence } from '../src/modules/weather/weather-confidence.service';

const targetAt = new Date('2030-01-01T10:00:00.000Z');

describe('calculateWeatherConfidence', () => {
  it('returns a deterministic high score for a complete fresh sample set', () => {
    const result = calculateWeatherConfidence({
      evaluatedAt: targetAt,
      homeAvailable: true,
      samples: [
        {
          forecastAt: new Date('2030-01-01T10:00:00.000Z'),
          status: WeatherSampleStatus.SUCCESS,
          targetAt,
        },
      ],
    });
    expect(result).toEqual({
      level: 'HIGH',
      reasons: ['FULL_COVERAGE_FRESH_FORECAST'],
      score: 100,
    });
  });

  it('reports unavailable when the Home weather sample is unavailable', () => {
    expect(
      calculateWeatherConfidence({
        evaluatedAt: targetAt,
        homeAvailable: false,
        samples: [{ forecastAt: null, status: WeatherSampleStatus.FAILED, targetAt }],
      }),
    ).toEqual({
      level: 'UNAVAILABLE',
      reasons: ['HOME_SAMPLE_UNAVAILABLE'],
      score: null,
    });
  });

  it('reduces confidence for partial stale and incomplete source data', () => {
    const result = calculateWeatherConfidence({
      evaluatedAt: targetAt,
      homeAvailable: true,
      samples: [
        { forecastAt: targetAt, status: WeatherSampleStatus.STALE_FALLBACK, targetAt },
        { forecastAt: null, status: WeatherSampleStatus.MISSING_FIELDS, targetAt },
        { forecastAt: null, status: WeatherSampleStatus.FAILED, targetAt },
      ],
    });
    expect(result.level).toBe('MEDIUM');
    expect(result.reasons).toEqual(
      expect.arrayContaining([
        'PARTIAL_SAMPLE_COVERAGE',
        'STALE_FALLBACK_USED',
        'WEATHER_FIELDS_MISSING',
      ]),
    );
    expect(result.score).toBe(67);
  });
});
