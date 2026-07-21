import { parse } from 'csv-parse/sync';

import {
  FLIGHT_LOG_CSV_LIMITS,
  FLIGHT_LOG_CSV_OPTIONAL_HEADERS,
  FLIGHT_LOG_CSV_REQUIRED_HEADERS,
  FLIGHT_LOG_CSV_SCHEMA_VERSION,
  FLIGHT_LOG_CSV_VALIDATOR_VERSION,
} from './flight-log-csv.contract';

export type FlightLogCsvIssueCode =
  | 'CSV_ALTITUDE_OUT_OF_RANGE'
  | 'CSV_BATTERY_OUT_OF_RANGE'
  | 'CSV_CELL_LIMIT_EXCEEDED'
  | 'CSV_COLUMN_LIMIT_EXCEEDED'
  | 'CSV_DURATION_LIMIT_EXCEEDED'
  | 'CSV_ENCODING_INVALID'
  | 'CSV_FILE_EMPTY'
  | 'CSV_FORMULA_VALUE_REJECTED'
  | 'CSV_GPS_JUMP_SUSPECTED'
  | 'CSV_HEADER_DUPLICATE'
  | 'CSV_HEADER_EMPTY'
  | 'CSV_HEADER_MISSING'
  | 'CSV_LATITUDE_OUT_OF_RANGE'
  | 'CSV_LINE_LIMIT_EXCEEDED'
  | 'CSV_LONGITUDE_OUT_OF_RANGE'
  | 'CSV_MIME_UNSUPPORTED'
  | 'CSV_NUMERIC_INVALID'
  | 'CSV_ROW_COLUMN_MISMATCH'
  | 'CSV_ROW_LIMIT_EXCEEDED'
  | 'CSV_SPEED_OUT_OF_RANGE'
  | 'CSV_STRUCTURE_INVALID'
  | 'CSV_TIMESTAMP_DUPLICATE'
  | 'CSV_TIMESTAMP_INVALID'
  | 'CSV_TIMESTAMP_MISSING'
  | 'CSV_TIMESTAMP_NOT_INCREASING'
  | 'CSV_TIMESTAMP_TIMEZONE_REQUIRED'
  | 'CSV_TOO_FEW_ROWS'
  | 'CSV_UNKNOWN_HEADER';

export type FlightLogCsvValidationIssue = Readonly<{
  code: FlightLogCsvIssueCode;
  column: string | null;
  message: string;
  row: number | null;
  severity: 'ERROR' | 'WARNING';
  valuePreview: string | null;
}>;

export type FlightLogCsvValidationSummary = Readonly<{
  columnCount: number;
  durationPreviewSeconds: number | null;
  errorCount: number;
  firstTimestamp: string | null;
  issues: readonly FlightLogCsvValidationIssue[];
  issueCounts: Readonly<Record<string, number>>;
  lastTimestamp: string | null;
  rowCount: number;
  schemaVersion: typeof FLIGHT_LOG_CSV_SCHEMA_VERSION;
  status: 'FAILED' | 'PASSED' | 'PASSED_WITH_WARNINGS';
  validatedAt: string;
  validatorVersion: typeof FLIGHT_LOG_CSV_VALIDATOR_VERSION;
  warningCount: number;
}>;

export class FlightLogCsvValidationError extends Error {
  public constructor(
    public readonly summary: FlightLogCsvValidationSummary,
    public readonly statusCode: 400 | 413 | 415 | 422 = 422,
  ) {
    super('Flight Log CSV validation failed.');
    this.name = 'FlightLogCsvValidationError';
  }
}

type ValidatorOptions = Readonly<{ maxBytes: number; now?: Date }>;
type MutableSummary = {
  columnCount: number;
  errorCount: number;
  firstTimestamp: Date | null;
  issues: FlightLogCsvValidationIssue[];
  issueCounts: Record<string, number>;
  lastTimestamp: Date | null;
  rowCount: number;
  warningCount: number;
};

const timestampPattern =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;
const numericPattern = /^-?(?:\d+|\d*\.\d+)$/;
const knownHeaders = new Set<string>([
  ...FLIGHT_LOG_CSV_REQUIRED_HEADERS,
  ...FLIGHT_LOG_CSV_OPTIONAL_HEADERS,
]);

export function validateFlightLogCsv(
  bytes: Buffer,
  options: ValidatorOptions,
): FlightLogCsvValidationSummary {
  const summary: MutableSummary = {
    columnCount: 0,
    errorCount: 0,
    firstTimestamp: null,
    issues: [],
    issueCounts: {},
    lastTimestamp: null,
    rowCount: 0,
    warningCount: 0,
  };
  const now = options.now ?? new Date();
  if (bytes.byteLength === 0) return fail(summary, 'CSV_FILE_EMPTY', null, null, null, 400);
  if (bytes.byteLength > options.maxBytes)
    return fail(summary, 'CSV_ROW_LIMIT_EXCEEDED', null, null, null, 413);
  if (containsBinarySignature(bytes) || bytes.includes(0) || binaryRatio(bytes) > 0.05)
    return fail(summary, 'CSV_ENCODING_INVALID', null, null, null, 415);

  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return fail(summary, 'CSV_ENCODING_INVALID', null, null, null, 415);
  }
  if (text.startsWith('\uFEFF')) text = text.slice(1);

  let records: string[][];
  try {
    records = parse(text, {
      bom: false,
      max_record_size: FLIGHT_LOG_CSV_LIMITS.maxLineLength,
      relax_column_count: true,
      skip_empty_lines: true,
      trim: false,
    }) as string[][];
  } catch {
    return fail(summary, 'CSV_STRUCTURE_INVALID', null, null, null, 422);
  }
  if (records.length === 0) return fail(summary, 'CSV_FILE_EMPTY', null, null, null, 400);
  const headers = records[0]?.map((value) => value.trim()) ?? [];
  summary.columnCount = headers.length;
  if (headers.length > FLIGHT_LOG_CSV_LIMITS.maxColumns)
    return fail(summary, 'CSV_COLUMN_LIMIT_EXCEEDED', null, null, null, 422);
  if (headers.some((header) => header.length === 0))
    return fail(summary, 'CSV_HEADER_EMPTY', null, null, null, 422);
  if (new Set(headers).size !== headers.length)
    return fail(summary, 'CSV_HEADER_DUPLICATE', null, null, null, 422);
  for (const required of FLIGHT_LOG_CSV_REQUIRED_HEADERS)
    if (!headers.includes(required))
      return fail(summary, 'CSV_HEADER_MISSING', null, required, null, 422);
  for (const header of headers)
    if (!knownHeaders.has(header))
      return fail(summary, 'CSV_UNKNOWN_HEADER', null, header, null, 422);

  const rows = records.slice(1);
  if (rows.length < FLIGHT_LOG_CSV_LIMITS.minRows)
    return fail(summary, 'CSV_TOO_FEW_ROWS', null, null, null, 422);
  if (rows.length > FLIGHT_LOG_CSV_LIMITS.maxRows)
    return fail(summary, 'CSV_ROW_LIMIT_EXCEEDED', null, null, null, 422);

  let previousTimestamp: Date | null = null;
  let previousCoordinate: Readonly<{ latitude: number; longitude: number }> | null = null;
  for (const [index, row] of rows.entries()) {
    const rowNumber = index + 2;
    summary.rowCount += 1;
    if (row.length !== headers.length)
      return fail(summary, 'CSV_ROW_COLUMN_MISMATCH', rowNumber, null, null, 422);
    if (row.some((cell) => Buffer.byteLength(cell, 'utf8') > FLIGHT_LOG_CSV_LIMITS.maxCellBytes))
      return fail(summary, 'CSV_CELL_LIMIT_EXCEEDED', rowNumber, null, null, 422);
    const values = new Map(headers.map((header, column) => [header, row[column]?.trim() ?? '']));
    const timestamp = parseTimestamp(values.get('timestamp') ?? '', rowNumber, summary, now);
    if (timestamp === null) throw new FlightLogCsvValidationError(toSummary(summary), 422);
    if (previousTimestamp !== null) {
      if (timestamp.getTime() === previousTimestamp.getTime())
        return fail(summary, 'CSV_TIMESTAMP_DUPLICATE', rowNumber, 'timestamp', null, 422);
      if (timestamp <= previousTimestamp)
        return fail(summary, 'CSV_TIMESTAMP_NOT_INCREASING', rowNumber, 'timestamp', null, 422);
    }
    const latitude = parseNumber(
      values.get('latitude') ?? '',
      rowNumber,
      'latitude',
      -90,
      90,
      summary,
    );
    const longitude = parseNumber(
      values.get('longitude') ?? '',
      rowNumber,
      'longitude',
      -180,
      180,
      summary,
    );
    parseNumber(values.get('altitude_m') ?? '', rowNumber, 'altitude_m', -1_000, 20_000, summary);
    parseNumber(values.get('battery_percent') ?? '', rowNumber, 'battery_percent', 0, 100, summary);
    parseOptionalNumber(
      values.get('speed_mps'),
      rowNumber,
      'speed_mps',
      0,
      FLIGHT_LOG_CSV_LIMITS.maxSpeedMps,
      summary,
    );
    parseOptionalNumber(
      values.get('horizontal_accuracy_m'),
      rowNumber,
      'horizontal_accuracy_m',
      0,
      FLIGHT_LOG_CSV_LIMITS.maxAccuracyMeters,
      summary,
    );
    parseOptionalNumber(
      values.get('vertical_accuracy_m'),
      rowNumber,
      'vertical_accuracy_m',
      0,
      FLIGHT_LOG_CSV_LIMITS.maxAccuracyMeters,
      summary,
    );
    parseSatelliteCount(values.get('satellite_count'), rowNumber, summary);
    parseBoolean(values.get('is_flying'), rowNumber, summary);
    if (previousCoordinate !== null && previousTimestamp !== null) {
      const elapsedSeconds = (timestamp.getTime() - previousTimestamp.getTime()) / 1_000;
      if (haversineMeters(previousCoordinate, { latitude, longitude }) / elapsedSeconds > 100)
        issue(summary, 'CSV_GPS_JUMP_SUSPECTED', 'WARNING', rowNumber, null, null);
    }
    previousTimestamp = timestamp;
    previousCoordinate = { latitude, longitude };
    summary.firstTimestamp ??= timestamp;
    summary.lastTimestamp = timestamp;
  }
  const duration = (summary.lastTimestamp!.getTime() - summary.firstTimestamp!.getTime()) / 1_000;
  if (duration > FLIGHT_LOG_CSV_LIMITS.maxDurationSeconds)
    return fail(summary, 'CSV_DURATION_LIMIT_EXCEEDED', null, 'timestamp', null, 422);
  return toSummary(summary);
}

function containsBinarySignature(bytes: Buffer): boolean {
  const prefix = bytes.subarray(0, 8).toString('binary');
  return (
    prefix.startsWith('PK\x03\x04') ||
    prefix.startsWith('%PDF-') ||
    prefix.startsWith('\x89PNG') ||
    prefix.startsWith('\xff\xd8\xff') ||
    prefix.startsWith('GIF87a') ||
    prefix.startsWith('GIF89a') ||
    prefix.startsWith('MZ') ||
    prefix.startsWith('\xff\xfe') ||
    prefix.startsWith('\xfe\xff')
  );
}
function binaryRatio(bytes: Buffer): number {
  let binary = 0;
  for (const byte of bytes) if (byte < 9 || (byte > 13 && byte < 32)) binary += 1;
  return binary / bytes.byteLength;
}
function parseTimestamp(
  value: string,
  row: number,
  summary: MutableSummary,
  now: Date,
): Date | null {
  if (value.length === 0) {
    issue(summary, 'CSV_TIMESTAMP_MISSING', 'ERROR', row, 'timestamp', null);
    return null;
  }
  const match = timestampPattern.exec(value);
  if (match === null) {
    issue(
      summary,
      value.includes('T') ? 'CSV_TIMESTAMP_TIMEZONE_REQUIRED' : 'CSV_TIMESTAMP_INVALID',
      'ERROR',
      row,
      'timestamp',
      value,
    );
    return null;
  }
  const [, year, month, day, hour, minute, second] = match;
  if (!isCalendarDate(year, month, day, hour, minute, second)) {
    issue(summary, 'CSV_TIMESTAMP_INVALID', 'ERROR', row, 'timestamp', value);
    return null;
  }
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime()) || parsed.getTime() > now.getTime() + 86_400_000) {
    issue(summary, 'CSV_TIMESTAMP_INVALID', 'ERROR', row, 'timestamp', value);
    return null;
  }
  return parsed;
}
function isCalendarDate(
  year: string,
  month: string,
  day: string,
  hour: string,
  minute: string,
  second: string,
): boolean {
  const value = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return (
    value.getUTCFullYear() === Number(year) &&
    value.getUTCMonth() === Number(month) - 1 &&
    value.getUTCDate() === Number(day) &&
    Number(hour) <= 23 &&
    Number(minute) <= 59 &&
    Number(second) <= 59
  );
}
function parseNumber(
  value: string,
  row: number,
  column: 'altitude_m' | 'battery_percent' | 'latitude' | 'longitude',
  minimum: number,
  maximum: number,
  summary: MutableSummary,
): number {
  if (isFormula(value)) fail(summary, 'CSV_FORMULA_VALUE_REJECTED', row, column, value, 422);
  if (!numericPattern.test(value) || !Number.isFinite(Number(value)))
    fail(summary, 'CSV_NUMERIC_INVALID', row, column, value, 422);
  const numeric = Number(value);
  if (numeric < minimum || numeric > maximum) {
    const code =
      column === 'latitude'
        ? 'CSV_LATITUDE_OUT_OF_RANGE'
        : column === 'longitude'
          ? 'CSV_LONGITUDE_OUT_OF_RANGE'
          : column === 'altitude_m'
            ? 'CSV_ALTITUDE_OUT_OF_RANGE'
            : 'CSV_BATTERY_OUT_OF_RANGE';
    fail(summary, code, row, column, value, 422);
  }
  return numeric;
}
function parseOptionalNumber(
  value: string | undefined,
  row: number,
  column: 'horizontal_accuracy_m' | 'speed_mps' | 'vertical_accuracy_m',
  minimum: number,
  maximum: number,
  summary: MutableSummary,
): void {
  if (value === undefined || value.length === 0) return;
  if (isFormula(value)) fail(summary, 'CSV_FORMULA_VALUE_REJECTED', row, column, value, 422);
  if (!numericPattern.test(value) || !Number.isFinite(Number(value)))
    fail(summary, 'CSV_NUMERIC_INVALID', row, column, value, 422);
  if (Number(value) < minimum || Number(value) > maximum)
    fail(summary, 'CSV_SPEED_OUT_OF_RANGE', row, column, value, 422);
}
function parseSatelliteCount(
  value: string | undefined,
  row: number,
  summary: MutableSummary,
): void {
  if (value === undefined || value.length === 0) return;
  if (!/^\d+$/.test(value) || Number(value) > FLIGHT_LOG_CSV_LIMITS.maxSatelliteCount)
    fail(summary, 'CSV_NUMERIC_INVALID', row, 'satellite_count', value, 422);
}
function parseBoolean(value: string | undefined, row: number, summary: MutableSummary): void {
  if (value === undefined || value.length === 0) return;
  if (!['true', 'false', '0', '1'].includes(value.toLowerCase()))
    fail(summary, 'CSV_NUMERIC_INVALID', row, 'is_flying', value, 422);
}
function isFormula(value: string): boolean {
  return /^[=@+]/.test(value);
}
function haversineMeters(
  left: Readonly<{ latitude: number; longitude: number }>,
  right: Readonly<{ latitude: number; longitude: number }>,
): number {
  const radians = Math.PI / 180;
  const latitude = (right.latitude - left.latitude) * radians;
  const longitude = (right.longitude - left.longitude) * radians;
  const a =
    Math.sin(latitude / 2) ** 2 +
    Math.cos(left.latitude * radians) *
      Math.cos(right.latitude * radians) *
      Math.sin(longitude / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function issue(
  summary: MutableSummary,
  code: FlightLogCsvIssueCode,
  severity: 'ERROR' | 'WARNING',
  row: number | null,
  column: string | null,
  value: string | null,
): void {
  summary.issueCounts[code] = (summary.issueCounts[code] ?? 0) + 1;
  if (severity === 'ERROR') summary.errorCount += 1;
  else summary.warningCount += 1;
  if (summary.issues.length < FLIGHT_LOG_CSV_LIMITS.maxIssueDetails)
    summary.issues.push({
      code,
      column,
      message: code.replaceAll('_', ' ').toLowerCase(),
      row,
      severity,
      valuePreview: value === null ? null : value.slice(0, 120),
    });
}
function fail(
  summary: MutableSummary,
  code: FlightLogCsvIssueCode,
  row: number | null,
  column: string | null,
  value: string | null,
  statusCode: 400 | 413 | 415 | 422,
): never {
  issue(summary, code, 'ERROR', row, column, value);
  throw new FlightLogCsvValidationError(toSummary(summary), statusCode);
}
function toSummary(summary: MutableSummary): FlightLogCsvValidationSummary {
  const durationPreviewSeconds =
    summary.firstTimestamp === null || summary.lastTimestamp === null
      ? null
      : (summary.lastTimestamp.getTime() - summary.firstTimestamp.getTime()) / 1_000;
  return Object.freeze({
    columnCount: summary.columnCount,
    durationPreviewSeconds,
    errorCount: summary.errorCount,
    firstTimestamp: summary.firstTimestamp?.toISOString() ?? null,
    issues: Object.freeze(summary.issues.map((entry) => Object.freeze(entry))),
    issueCounts: Object.freeze({ ...summary.issueCounts }),
    lastTimestamp: summary.lastTimestamp?.toISOString() ?? null,
    rowCount: summary.rowCount,
    schemaVersion: FLIGHT_LOG_CSV_SCHEMA_VERSION,
    status:
      summary.errorCount > 0
        ? 'FAILED'
        : summary.warningCount > 0
          ? 'PASSED_WITH_WARNINGS'
          : 'PASSED',
    validatedAt: new Date().toISOString(),
    validatorVersion: FLIGHT_LOG_CSV_VALIDATOR_VERSION,
    warningCount: summary.warningCount,
  });
}
