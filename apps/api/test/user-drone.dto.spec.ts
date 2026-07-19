import { describe, expect, it } from 'vitest';

import { createUserDroneSchema } from '@api/modules/user-drones/dto/create-user-drone.dto';
import { updateUserDroneSchema } from '@api/modules/user-drones/dto/update-user-drone.dto';

const customSpecs = {
  weightKg: 1.2,
  cruiseSpeedMps: 12,
  maxSpeedMps: 18,
  maxWindSpeedMps: 10,
  nominalFlightMinutes: 28,
};

describe('user drone request validation', () => {
  it('accepts exactly one complete configuration mode', () => {
    expect(
      createUserDroneSchema.safeParse({ displayName: 'Survey drone', droneModelId: '42' }).success,
    ).toBe(true);
    expect(
      createUserDroneSchema.safeParse({ displayName: 'Custom drone', customSpecs }).success,
    ).toBe(true);
  });

  it('rejects client ownership fields and incomplete or conflicting configurations', () => {
    expect(
      createUserDroneSchema.safeParse({
        displayName: 'Spoofed owner',
        droneModelId: '42',
        ownerId: '999',
      }).success,
    ).toBe(false);
    expect(createUserDroneSchema.safeParse({ displayName: 'No configuration' }).success).toBe(
      false,
    );
    expect(
      createUserDroneSchema.safeParse({
        displayName: 'Conflicting configuration',
        droneModelId: '42',
        customSpecs,
      }).success,
    ).toBe(false);
    expect(
      createUserDroneSchema.safeParse({
        displayName: 'Partial custom configuration',
        customSpecs: { weightKg: 1.2 },
      }).success,
    ).toBe(false);
  });

  it('rejects invalid custom specifications and ambiguous updates', () => {
    expect(
      createUserDroneSchema.safeParse({
        displayName: 'Invalid speed',
        customSpecs: { ...customSpecs, maxSpeedMps: 10 },
      }).success,
    ).toBe(false);
    expect(
      createUserDroneSchema.safeParse({
        displayName: 'Invalid value type',
        customSpecs: { ...customSpecs, weightKg: '1.2' },
      }).success,
    ).toBe(false);
    expect(updateUserDroneSchema.safeParse({}).success).toBe(false);
    expect(updateUserDroneSchema.safeParse({ droneModelId: '42', customSpecs }).success).toBe(
      false,
    );
  });
});
