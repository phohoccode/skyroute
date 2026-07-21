import { WeatherSampleStatus } from '@api/modules/analyses/entities/analysis-weather-snapshot.entity';

export const WEATHER_CONFIDENCE_VERSION = 'weather-confidence-mvp-v1';

export type WeatherConfidence = Readonly<{
  level: 'HIGH' | 'MEDIUM' | 'LOW' | 'UNAVAILABLE';
  reasons: readonly string[];
  score: number | null;
}>;

export function calculateWeatherConfidence(
  input: Readonly<{
    evaluatedAt: Date;
    homeAvailable: boolean;
    samples: readonly Readonly<{
      forecastAt: Date | null;
      status: WeatherSampleStatus;
      targetAt: Date;
    }>[];
  }>,
): WeatherConfidence {
  const usable = input.samples.filter(
    (sample) =>
      sample.status === WeatherSampleStatus.SUCCESS ||
      sample.status === WeatherSampleStatus.STALE_FALLBACK ||
      sample.status === WeatherSampleStatus.MISSING_FIELDS,
  );
  if (!input.homeAvailable || usable.length === 0) {
    return {
      level: 'UNAVAILABLE',
      reasons: [!input.homeAvailable ? 'HOME_SAMPLE_UNAVAILABLE' : 'NO_USABLE_SAMPLES'],
      score: null,
    };
  }
  const reasons: string[] = [];
  let score = 100;
  const coverage = usable.length / input.samples.length;
  if (coverage < 1) {
    score -= Math.round((1 - coverage) * 40);
    reasons.push('PARTIAL_SAMPLE_COVERAGE');
  }
  const staleCount = input.samples.filter(
    (sample) => sample.status === WeatherSampleStatus.STALE_FALLBACK,
  ).length;
  if (staleCount > 0) {
    score -= Math.min(30, staleCount * 10);
    reasons.push('STALE_FALLBACK_USED');
  }
  const missingFields = input.samples.filter(
    (sample) => sample.status === WeatherSampleStatus.MISSING_FIELDS,
  ).length;
  if (missingFields > 0) {
    score -= Math.min(20, missingFields * 10);
    reasons.push('WEATHER_FIELDS_MISSING');
  }
  const maximumLeadHours = Math.max(
    ...usable.map((sample) =>
      sample.forecastAt === null
        ? 0
        : Math.max(0, (sample.forecastAt.getTime() - input.evaluatedAt.getTime()) / 3_600_000),
    ),
  );
  if (maximumLeadHours > 168) {
    score -= 30;
    reasons.push('LONG_FORECAST_LEAD');
  } else if (maximumLeadHours > 72) {
    score -= 15;
    reasons.push('EXTENDED_FORECAST_LEAD');
  } else if (maximumLeadHours > 24) {
    score -= 5;
    reasons.push('FORECAST_LEAD_OVER_24H');
  }
  const maximumOffsetMinutes = Math.max(
    ...usable.map((sample) =>
      sample.forecastAt === null
        ? 0
        : Math.abs(sample.forecastAt.getTime() - sample.targetAt.getTime()) / 60_000,
    ),
  );
  if (maximumOffsetMinutes > 30) {
    score -= 10;
    reasons.push('FORECAST_TIME_OFFSET');
  }
  score = Math.max(0, Math.min(100, Math.round(score)));
  return {
    level: score >= 80 ? 'HIGH' : score >= 55 ? 'MEDIUM' : 'LOW',
    reasons: reasons.length === 0 ? ['FULL_COVERAGE_FRESH_FORECAST'] : reasons,
    score,
  };
}
