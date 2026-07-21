import { describe, expect, it, vi } from 'vitest';
import type { ConfigType } from '@nestjs/config';

import type { weatherConfig } from '@api/config/weather.config';
import { AnalysisProviderType } from '@api/modules/analyses/entities/analysis.enums';
import {
  WeatherSampleStatus,
  WeatherSampleType,
} from '@api/modules/analyses/entities/analysis-weather-snapshot.entity';
import type { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { WeatherEvaluationService } from '@api/modules/weather/weather-evaluation.service';

const config = {
  apiBaseUrl: 'https://api.open-meteo.com/v1/forecast',
  cacheTtlSeconds: 900,
  fetchConcurrency: 2,
  lowVisibilityWarningMeters: 1_000,
  maxSamplePoints: 6,
  maxStaleAgeSeconds: 3_600,
  minSampleCoverageRatio: 0.5,
  precipitationWarningMillimeters: 1,
  precipitationWarningProbabilityPercent: 50,
  provider: 'OPEN_METEO',
  requestTimeoutMs: 5_000,
  windWarningRatio: 0.8,
} satisfies ConfigType<typeof weatherConfig>;

describe('WeatherEvaluationService', () => {
  it('persists a wind blocker when an immutable sample exceeds the analysis wind limit', async () => {
    const snapshotsRepository = {
      find: vi.fn().mockResolvedValue([
        {
          cacheHit: false,
          forecastAt: new Date('2030-01-01T10:00:00.000Z'),
          latitude: '16.0000000',
          longitude: '108.0000000',
          normalizedPayload: {
            conditions: { windGustMetersPerSecond: 14, windSpeedMetersPerSecond: 13 },
          },
          providerName: 'OPEN_METEO',
          providerVersion: 'forecast-api-v1',
          sampleKey: 'home',
          sampleType: WeatherSampleType.HOME,
          segmentIndex: null,
          status: WeatherSampleStatus.SUCCESS,
          targetAt: new Date('2030-01-01T10:30:00.000Z'),
          waypointOrder: 0,
        },
      ]),
    };
    const provider = {
      coverageMetadata: null,
      qualityMetadata: null,
      providerType: AnalysisProviderType.WEATHER,
    };
    const providerRepository = {
      findOne: vi.fn().mockResolvedValue(provider),
      save: vi.fn().mockResolvedValue(provider),
    };
    const findingsRepository = { count: vi.fn().mockResolvedValue(0) };
    const segmentsRepository = { find: vi.fn().mockResolvedValue([]) };
    const query = vi.fn().mockResolvedValue(undefined);
    const manager = {
      getRepository: vi.fn((entity: unknown) => {
        const name = typeof entity === 'function' ? entity.name : '';
        if (name === 'AnalysisWeatherSnapshot') return snapshotsRepository;
        if (name === 'AnalysisProviderSnapshot') return providerRepository;
        if (name === 'RiskFinding') return findingsRepository;
        return segmentsRepository;
      }),
      query,
    };
    const dataSource = {
      transaction: vi.fn((callback: (value: typeof manager) => Promise<unknown>) =>
        callback(manager),
      ),
    };
    const service = new WeatherEvaluationService(dataSource as never, config);
    const analysis = {
      id: '55',
      inputSnapshot: { drone: { effectiveSpecifications: { maxWindSpeedMps: 12 } } },
    } as unknown as FlightAnalysis;

    const result = await service.evaluate(analysis);

    expect(result.findingCount).toBe(2);
    expect(query).toHaveBeenCalledTimes(2);
    const windValues = query.mock.calls[0]?.[1] as readonly unknown[];
    const gustValues = query.mock.calls[1]?.[1] as readonly unknown[];
    expect(windValues).toEqual(expect.arrayContaining(['WEATHER_WIND_LIMIT_EXCEEDED', true]));
    expect(gustValues).toEqual(expect.arrayContaining(['WEATHER_GUST_LIMIT_EXCEEDED', true]));
    expect(String(windValues[9])).toContain('"threshold":12');
    expect(String(gustValues[9])).toContain('"threshold":12');
  });
});
