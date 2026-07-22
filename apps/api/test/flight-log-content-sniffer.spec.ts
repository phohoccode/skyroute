import { describe, expect, it } from 'vitest';

import {
  FlightLogContentSniffError,
  sniffFlightLogCsvContent,
} from '@api/modules/flight-logs/security/flight-log-content-sniffer';

describe('Flight Log CSV content sniffer', () => {
  it.each([
    Buffer.from('timestamp,latitude\n2030-01-01T00:00:00Z,10'),
    Buffer.from('\uFEFFtimestamp,latitude\n2030-01-01T00:00:00Z,10'),
  ])('accepts bounded UTF-8 CSV-like text without parsing it', (bytes) => {
    expect(sniffFlightLogCsvContent(bytes).detectedType).toBe('CSV_TEXT');
  });

  it.each([
    Buffer.from('MZ executable renamed.csv'),
    Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x00]),
    Buffer.from('PK\u0003\u0004archive'),
    Buffer.from('%PDF-1.7'),
    Buffer.from('text\u0000payload'),
    Buffer.from([0xff, 0xfe, 0xfd]),
  ])('rejects executable, archive, document, binary, and invalid UTF-8 content', (bytes) => {
    expect(() => sniffFlightLogCsvContent(bytes)).toThrow(FlightLogContentSniffError);
  });

  it('rejects empty content', () => {
    expect(() => sniffFlightLogCsvContent(Buffer.alloc(0))).toThrowError(
      expect.objectContaining({ code: 'FLIGHT_LOG_FILE_CONTENT_INVALID' }),
    );
  });
});
