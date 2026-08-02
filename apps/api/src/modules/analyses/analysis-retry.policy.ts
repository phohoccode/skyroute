import { classifyWeatherCoverageFailure } from '@api/modules/weather/weather-analysis-failure';

import { WeatherSampleStatus } from './entities/analysis-weather-snapshot.entity';
import { FlightAnalysisStatus } from './entities/analysis.enums';

type RetryCandidate = Readonly<{
  failureCode?: string | null;
  failureRetryable: boolean | null;
  status: FlightAnalysisStatus;
  weatherSnapshots?: readonly Readonly<{
    failureCode: string | null;
    status: WeatherSampleStatus;
  }>[];
}>;

export function isAnalysisFailureRetryable(candidate: RetryCandidate): boolean {
  if (candidate.status !== FlightAnalysisStatus.FAILED) return false;
  if (candidate.failureRetryable === true) return true;
  if (candidate.failureCode !== 'WEATHER_MINIMUM_COVERAGE_NOT_MET') return false;

  const failedSamples = (candidate.weatherSnapshots ?? []).filter(
    (sample) =>
      sample.status === WeatherSampleStatus.FAILED ||
      sample.status === WeatherSampleStatus.MISSING_FIELDS ||
      sample.status === WeatherSampleStatus.UNSUPPORTED,
  );
  return (
    failedSamples.length > 0 &&
    classifyWeatherCoverageFailure(failedSamples.map((sample) => sample.failureCode)).retryable
  );
}
