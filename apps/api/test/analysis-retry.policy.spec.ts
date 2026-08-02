import { describe, expect, it } from 'vitest';

import { isAnalysisFailureRetryable } from '@api/modules/analyses/analysis-retry.policy';
import { FlightAnalysisStatus } from '@api/modules/analyses/entities/analysis.enums';
import { WeatherSampleStatus } from '@api/modules/analyses/entities/analysis-weather-snapshot.entity';

describe('analysis retry policy', () => {
  it('allows any failed attempt explicitly marked retryable by the worker', () => {
    expect(
      isAnalysisFailureRetryable({
        failureRetryable: true,
        status: FlightAnalysisStatus.FAILED,
      }),
    ).toBe(true);
  });

  it('rejects non-retryable and non-failed attempts', () => {
    expect(
      isAnalysisFailureRetryable({
        failureRetryable: false,
        status: FlightAnalysisStatus.FAILED,
      }),
    ).toBe(false);
    expect(
      isAnalysisFailureRetryable({
        failureRetryable: true,
        status: FlightAnalysisStatus.RUNNING,
      }),
    ).toBe(false);
  });

  it('recovers retryability for legacy aggregate failures from persisted sample codes', () => {
    expect(
      isAnalysisFailureRetryable({
        failureCode: 'WEATHER_MINIMUM_COVERAGE_NOT_MET',
        failureRetryable: false,
        status: FlightAnalysisStatus.FAILED,
        weatherSnapshots: [
          {
            failureCode: 'WEATHER_PROVIDER_TIMEOUT',
            status: WeatherSampleStatus.FAILED,
          },
        ],
      }),
    ).toBe(true);
    expect(
      isAnalysisFailureRetryable({
        failureCode: 'WEATHER_MINIMUM_COVERAGE_NOT_MET',
        failureRetryable: false,
        status: FlightAnalysisStatus.FAILED,
        weatherSnapshots: [
          {
            failureCode: 'WEATHER_FORECAST_TIME_UNSUPPORTED',
            status: WeatherSampleStatus.UNSUPPORTED,
          },
        ],
      }),
    ).toBe(false);
  });
});
