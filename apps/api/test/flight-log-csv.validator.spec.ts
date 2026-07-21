import { describe, expect, it } from 'vitest';

import {
  FlightLogCsvValidationError,
  validateFlightLogCsv,
} from '@api/modules/flight-logs/flight-log-csv.validator';

const now = new Date('2026-07-21T12:00:00.000Z');
const validCsv = [
  'timestamp,latitude,longitude,altitude_m,battery_percent,flight_mode',
  '2026-07-21T11:00:00Z,10.7769,106.7009,20,90,"AUTO, ROUTE"',
  '2026-07-21T11:01:00Z,10.7770,106.7010,22,89,MANUAL',
].join('\r\n');

function validate(input: string | Buffer) {
  return validateFlightLogCsv(Buffer.isBuffer(input) ? input : Buffer.from(input), {
    maxBytes: 1_048_576,
    now,
  });
}

function expectFailure(input: string | Buffer, code: string, statusCode = 422): void {
  try {
    validate(input);
    throw new Error('Expected CSV validation to fail');
  } catch (error) {
    expect(error).toBeInstanceOf(FlightLogCsvValidationError);
    const csvError = error as FlightLogCsvValidationError;
    expect(csvError.statusCode).toBe(statusCode);
    expect(csvError.summary.issueCounts).toHaveProperty(code, 1);
  }
}

describe('Flight Log CSV validator', () => {
  it('accepts RFC 4180 CSV with BOM, CRLF, quoted commas, and reports typed metadata', () => {
    const summary = validate(`\uFEFF${validCsv}`);

    expect(summary).toMatchObject({
      columnCount: 6,
      durationPreviewSeconds: 60,
      firstTimestamp: '2026-07-21T11:00:00.000Z',
      lastTimestamp: '2026-07-21T11:01:00.000Z',
      rowCount: 2,
      schemaVersion: 'flight-log-csv-mvp-v1',
      status: 'PASSED',
      validatorVersion: 'flight-log-csv-validator-mvp-v1',
    });
  });

  it('rejects unsupported headers, missing required headers, malformed CSV, and formula values safely', () => {
    const unknownHeader = validCsv.replace('flight_mode', 'unexpected');
    expectFailure(unknownHeader, 'CSV_UNKNOWN_HEADER');
    expectFailure(validCsv.replace('battery_percent,', ''), 'CSV_HEADER_MISSING');
    expectFailure(validCsv.replace('flight_mode', 'latitude'), 'CSV_HEADER_DUPLICATE');
    expectFailure(validCsv.replace('altitude_m', ''), 'CSV_HEADER_EMPTY');
    expectFailure(`${validCsv}\n"unterminated`, 'CSV_STRUCTURE_INVALID');
    expectFailure(`${validCsv}\n2026-07-21T11:02:00Z,10.8,106.8,20,89`, 'CSV_ROW_COLUMN_MISMATCH');
    expectFailure(validCsv.replace(',20,90,', ',=20,90,'), 'CSV_FORMULA_VALUE_REJECTED');
  });

  it('rejects binary, UTF-16, invalid UTF-8, and over-limit file inputs', () => {
    expectFailure(Buffer.from([0x50, 0x4b, 0x03, 0x04]), 'CSV_ENCODING_INVALID', 415);
    expectFailure(Buffer.from([0xff, 0xfe, 0x61, 0x00]), 'CSV_ENCODING_INVALID', 415);
    expectFailure(Buffer.from([0xc3, 0x28]), 'CSV_ENCODING_INVALID', 415);
    try {
      validateFlightLogCsv(Buffer.alloc(11), { maxBytes: 10, now });
      throw new Error('Expected a file-size error');
    } catch (error) {
      expect(error).toBeInstanceOf(FlightLogCsvValidationError);
      expect((error as FlightLogCsvValidationError).statusCode).toBe(413);
    }
  });

  it('rejects invalid timestamps, non-increasing data, numeric violations, and unsafe bounds', () => {
    expectFailure(validCsv.replace('2026-07-21T11:00:00Z', ''), 'CSV_TIMESTAMP_MISSING');
    expectFailure(
      validCsv.replace('2026-07-21T11:00:00Z', '2026-02-30T11:00:00Z'),
      'CSV_TIMESTAMP_INVALID',
    );
    expectFailure(
      validCsv.replace('2026-07-21T11:00:00Z', '2026-07-21T11:00:00'),
      'CSV_TIMESTAMP_TIMEZONE_REQUIRED',
    );
    expectFailure(
      validCsv.replace('2026-07-21T11:01:00Z', '2026-07-21T11:00:00Z'),
      'CSV_TIMESTAMP_DUPLICATE',
    );
    expectFailure(
      validCsv.replace('2026-07-21T11:01:00Z', '2026-07-21T10:59:59Z'),
      'CSV_TIMESTAMP_NOT_INCREASING',
    );
    expectFailure(validCsv.replace(',10.7769,', ',91,'), 'CSV_LATITUDE_OUT_OF_RANGE');
    expectFailure(validCsv.replace(',20,90,', ',20,101,'), 'CSV_BATTERY_OUT_OF_RANGE');
  });

  it('records GPS jumps as a deterministic review warning without invalidating the source data', () => {
    const summary = validate(
      validCsv
        .replace('10.7769,106.7009', '0,179.999')
        .replace('2026-07-21T11:01:00Z', '2026-07-21T11:00:01Z')
        .replace('10.7770,106.7010', '0,-179.999'),
    );

    expect(summary.status).toBe('PASSED_WITH_WARNINGS');
    expect(summary.issueCounts).toMatchObject({ CSV_GPS_JUMP_SUSPECTED: 1 });
    expect(summary.warningCount).toBe(1);
  });
});
