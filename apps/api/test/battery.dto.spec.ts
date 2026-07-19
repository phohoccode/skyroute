import { describe, expect, it } from 'vitest';

import { createBatterySchema, updateBatterySchema } from '@api/modules/user-drones/dto/battery.dto';

describe('battery request validation', () => {
  const validInput = {
    name: 'Flight battery A',
    capacityMilliampHours: 5_000.125,
    healthPercent: 80.25,
    cycleCount: 42,
  };

  it('accepts zero health and defaults omitted health at the service boundary', () => {
    expect(createBatterySchema.safeParse({ ...validInput, healthPercent: 0 }).success).toBe(true);
    expect(
      createBatterySchema.safeParse({ name: validInput.name, capacityMilliampHours: 5_000 })
        .success,
    ).toBe(true);
    expect(createBatterySchema.safeParse({ ...validInput, healthPercent: 100 }).success).toBe(true);
  });

  it('rejects invalid health, invalid decimal precision, and client-controlled ownership fields', () => {
    for (const healthPercent of [-0.01, 100.01, Number.NaN, Number.POSITIVE_INFINITY, '80']) {
      expect(createBatterySchema.safeParse({ ...validInput, healthPercent }).success).toBe(false);
    }

    expect(
      createBatterySchema.safeParse({ ...validInput, capacityMilliampHours: 5_000.1234 }).success,
    ).toBe(false);
    expect(createBatterySchema.safeParse({ ...validInput, ownerId: '999' }).success).toBe(false);
  });

  it('requires a non-empty update while preserving the meaning of an explicit zero', () => {
    expect(updateBatterySchema.safeParse({}).success).toBe(false);
    expect(updateBatterySchema.safeParse({ healthPercent: 0 }).success).toBe(true);
    expect(updateBatterySchema.safeParse({ cycleCount: -1 }).success).toBe(false);
  });
});
