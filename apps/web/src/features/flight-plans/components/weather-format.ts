import type { WeatherAnalysis } from '../api/analysis-api';

const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export function compassDirection(degrees: number | null): string | null {
  if (degrees === null || !Number.isFinite(degrees)) return null;
  const normalized = ((degrees % 360) + 360) % 360;
  return compass[Math.floor((normalized + 22.5) / 45) % compass.length] ?? null;
}

export function windDirectionText(degrees: number | null): string {
  const compassLabel = compassDirection(degrees);
  return degrees === null || compassLabel === null
    ? 'Direction unavailable'
    : `${degrees.toFixed(0)} degrees ${compassLabel}, wind from this direction`;
}

export function formatNumber(value: number | null, unit: string, digits = 1): string {
  return value === null ? 'Not available' : `${value.toFixed(digits)} ${unit}`;
}

export function formatVisibility(value: number | null): string {
  if (value === null) return 'Not available';
  return value >= 1_000 ? `${(value / 1_000).toFixed(1)} km` : `${value.toFixed(0)} m`;
}

export function formatTimestamp(value: string | null): string {
  if (value === null) return 'Not available';
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? `${date.toLocaleString()} (${Intl.DateTimeFormat().resolvedOptions().timeZone})`
    : 'Not available';
}

export function sampleLabel(sample: WeatherAnalysis['samples'][number]): string {
  if (sample.sampleType === 'HOME') return 'Home Point';
  if (sample.sampleType === 'WAYPOINT') return `Waypoint ${sample.waypointOrder ?? '?'}`;
  if (sample.segmentIndex === null) return 'Route sample';
  return `Route segment ${sample.segmentIndex + 1}`;
}

export function confidenceReason(reason: string): string {
  const messages: Readonly<Record<string, string>> = {
    EXTENDED_FORECAST_LEAD: 'Forecast is several days ahead.',
    FORECAST_LEAD_OVER_24H: 'Forecast is more than 24 hours ahead.',
    FORECAST_TIME_OFFSET: 'Forecast record time differs from the mission target time.',
    FULL_COVERAGE_FRESH_FORECAST: 'Full route coverage with fresh forecast data.',
    HOME_SAMPLE_UNAVAILABLE: 'The required Home Point weather sample is unavailable.',
    LONG_FORECAST_LEAD: 'Forecast is far ahead of the mission time.',
    NO_USABLE_SAMPLES: 'No usable weather samples are available.',
    PARTIAL_SAMPLE_COVERAGE: 'Some route samples are unavailable.',
    STALE_FALLBACK_USED: 'Stale cached data was used after a provider refresh failed.',
    WEATHER_FIELDS_MISSING: 'Some weather fields are unavailable.',
  };
  return messages[reason] ?? 'Weather data quality has a provider-reported limitation.';
}
