import { parse } from 'csv-parse/sync';

import { FLIGHT_LOG_CSV_LIMITS } from './flight-log-csv.contract';
import {
  validateFlightLogCsv,
  type FlightLogCsvValidationSummary,
} from './flight-log-csv.validator';

export type NormalizedFlightLogSample = Readonly<{
  altitudeMeters: string;
  batteryPercent: string;
  flightMode: string | null;
  horizontalAccuracyMeters: string | null;
  isFlying: boolean | null;
  latitude: string;
  longitude: string;
  satelliteCount: number | null;
  sequence: number;
  sourceRowNumber: number;
  speedMps: string | null;
  timestamp: Date;
  verticalAccuracyMeters: string | null;
}>;
export type NormalizedFlightLogCsv = Readonly<{
  samples: readonly NormalizedFlightLogSample[];
  validation: FlightLogCsvValidationSummary;
}>;

export function normalizeFlightLogCsv(bytes: Buffer, maxBytes: number): NormalizedFlightLogCsv {
  const validation = validateFlightLogCsv(bytes, { maxBytes });
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
  const [headers, ...records] = parse(text, {
    bom: false,
    max_record_size: FLIGHT_LOG_CSV_LIMITS.maxLineLength,
    skip_empty_lines: true,
  }) as string[][];
  const samples = records.map((record, index) => {
    const values = new Map(headers.map((header, column) => [header.trim(), record[column].trim()]));
    const optional = (name: string): string | null => values.get(name) || null;
    const bool = optional('is_flying');
    return {
      altitudeMeters: values.get('altitude_m')!,
      batteryPercent: values.get('battery_percent')!,
      flightMode: optional('flight_mode'),
      horizontalAccuracyMeters: optional('horizontal_accuracy_m'),
      isFlying: bool === null ? null : bool === 'true' || bool === '1',
      latitude: values.get('latitude')!,
      longitude: values.get('longitude')!,
      satelliteCount:
        optional('satellite_count') === null ? null : Number(optional('satellite_count')),
      sequence: index,
      sourceRowNumber: index + 2,
      speedMps: optional('speed_mps'),
      timestamp: new Date(values.get('timestamp')!),
      verticalAccuracyMeters: optional('vertical_accuracy_m'),
    } satisfies NormalizedFlightLogSample;
  });
  return { samples, validation };
}
