import { describe, expect, it } from 'vitest';

import {
  createFlightLogSchema,
  markFlightLogInvalidSchema,
  updateFlightLogSchema,
} from '@api/modules/flight-logs/dto/flight-log.dto';

describe('flight log DTOs', () => {
  const input = {
    flightPlanId: '1',
    title: ' Afternoon survey ',
    startedAt: '2030-01-01T10:00:00.000Z',
  };

  it('accepts manual summary fields but rejects client-owned source and quality fields', () => {
    expect(createFlightLogSchema.parse(input)).toMatchObject({ title: 'Afternoon survey' });
    expect(createFlightLogSchema.safeParse({ ...input, ownerId: '2' }).success).toBe(false);
    expect(createFlightLogSchema.safeParse({ ...input, sourceType: 'CSV_UPLOAD' }).success).toBe(
      false,
    );
    expect(createFlightLogSchema.safeParse({ ...input, qualityStatus: 'CONFIRMED' }).success).toBe(
      false,
    );
  });

  it('rejects invalid manual numeric values and invalidation reasons outside the allowlist', () => {
    expect(
      createFlightLogSchema.safeParse({ ...input, actualBatteryStartPercent: 100.001 }).success,
    ).toBe(false);
    expect(createFlightLogSchema.safeParse({ ...input, actualDurationSeconds: 0 }).success).toBe(
      false,
    );
    expect(markFlightLogInvalidSchema.safeParse({ reasonCode: 'SYSTEM_ONLY' }).success).toBe(false);
  });

  it('allows explicit correction fields without direct quality or source mutation', () => {
    expect(
      updateFlightLogSchema.safeParse({ actualDistanceMeters: 1_250.5, analysisId: null }).success,
    ).toBe(true);
    expect(updateFlightLogSchema.safeParse({}).success).toBe(false);
    expect(updateFlightLogSchema.safeParse({ qualityStatus: 'CONFIRMED' }).success).toBe(false);
  });
});
