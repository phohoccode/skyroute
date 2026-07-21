export const FLIGHT_LOG_CSV_SCHEMA_VERSION = 'flight-log-csv-mvp-v1';
export const FLIGHT_LOG_CSV_REQUIRED_HEADERS = [
  'timestamp',
  'latitude',
  'longitude',
  'altitude_m',
  'battery_percent',
] as const;
export const FLIGHT_LOG_CSV_OPTIONAL_HEADERS = [
  'speed_mps',
  'horizontal_accuracy_m',
  'vertical_accuracy_m',
  'satellite_count',
  'flight_mode',
  'is_flying',
] as const;
export const FLIGHT_LOG_CSV_TEMPLATE = `${[...FLIGHT_LOG_CSV_REQUIRED_HEADERS, 'speed_mps'].join(',')}\n2026-01-01T08:30:00.000Z,10.762622,106.660172,30.0,100.0,8.5\n2026-01-01T08:30:01.000Z,10.762630,106.660180,31.0,99.8,8.2\n`;
export const FLIGHT_LOG_CSV_LIMITS = {
  maxCellBytes: 1_024,
  maxColumns: 16,
  maxLineLength: 4_096,
  maxRows: 10_000,
  minRows: 2,
  maxDurationSeconds: 86_400,
  futureToleranceSeconds: 86_400,
  maxSpeedMps: 100,
  maxAccuracyMeters: 10_000,
  maxSatelliteCount: 200,
  maxIssueDetails: 50,
} as const;

export const FLIGHT_LOG_CSV_ALLOWED_MIME_TYPES = [
  'text/csv',
  'application/csv',
  'text/plain',
  'application/vnd.ms-excel',
] as const;
export const FLIGHT_LOG_CSV_VALIDATOR_VERSION = 'flight-log-csv-validator-mvp-v1';
