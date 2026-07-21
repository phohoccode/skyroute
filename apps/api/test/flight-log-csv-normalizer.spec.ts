import { describe, expect, it } from 'vitest';

import { normalizeFlightLogCsv } from '@api/modules/flight-logs/flight-log-csv-normalizer';

describe('Flight Log CSV normalizer', () => {
  it('preserves CSV order and normalizes optional values without rounding telemetry', () => {
    const csv = Buffer.from(
      [
        'timestamp,latitude,longitude,altitude_m,battery_percent,speed_mps,is_flying,flight_mode',
        '2026-07-21T11:00:00.123Z,10.7769123,106.7009123,20.125,90.5,8.125,true,AUTO',
        '2026-07-21T11:00:01.456Z,10.7769124,106.7009124,20.875,89.75,,,',
      ].join('\r\n'),
    );

    const result = normalizeFlightLogCsv(csv, 1_048_576);

    expect(result.validation.status).toBe('PASSED');
    expect(result.samples).toEqual([
      expect.objectContaining({
        altitudeMeters: '20.125',
        batteryPercent: '90.5',
        flightMode: 'AUTO',
        isFlying: true,
        latitude: '10.7769123',
        longitude: '106.7009123',
        sequence: 0,
        sourceRowNumber: 2,
        speedMps: '8.125',
        timestamp: new Date('2026-07-21T11:00:00.123Z'),
      }),
      expect.objectContaining({
        altitudeMeters: '20.875',
        batteryPercent: '89.75',
        flightMode: null,
        isFlying: null,
        sequence: 1,
        sourceRowNumber: 3,
        speedMps: null,
        timestamp: new Date('2026-07-21T11:00:01.456Z'),
      }),
    ]);
  });
});
