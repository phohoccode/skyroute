import { describe, expect, it } from 'vitest';

import {
  bulkCreateDroneModelDraftsSchema,
  createDroneModelSchema,
  MAX_BULK_DRONE_MODEL_DRAFTS,
} from '@api/modules/admin/admin-management.dto';

const validInput = {
  manufacturer: 'SkyRoute Demo',
  modelName: 'Survey One',
  version: 1,
  weightKg: 0.249,
  cruiseSpeedMps: 6,
  maxSpeedMps: 16,
  maxWindSpeedMps: 10.7,
  nominalFlightMinutes: 34,
};

describe('Admin create drone model DTO', () => {
  it('accepts the documented fields and trims identity strings', () => {
    expect(
      createDroneModelSchema.parse({
        ...validInput,
        manufacturer: '  SkyRoute Demo  ',
        modelName: '  Survey One  ',
      }),
    ).toEqual(validInput);
  });

  it.each([
    'id',
    'status',
    'createdAt',
    'updatedAt',
    'archivedAt',
    'publishedAt',
    'createdBy',
    'ownerId',
    'revision',
  ])('rejects the system field %s', (field) => {
    expect(
      createDroneModelSchema.safeParse({ ...validInput, [field]: 'not-allowed' }).success,
    ).toBe(false);
  });

  it.each([
    { version: 0 },
    { version: 1.5 },
    { weightKg: 0 },
    { cruiseSpeedMps: -1 },
    { maxSpeedMps: Number.POSITIVE_INFINITY },
    { maxWindSpeedMps: -1 },
    { nominalFlightMinutes: 100_001 },
  ])('rejects invalid numeric values: %j', (override) => {
    expect(createDroneModelSchema.safeParse({ ...validInput, ...override }).success).toBe(false);
  });
});

describe('Admin bulk create drone model DTO', () => {
  it('reuses the single-model schema for one or many items', () => {
    expect(
      bulkCreateDroneModelDraftsSchema.parse({
        items: [
          { ...validInput, manufacturer: '  SkyRoute Demo  ' },
          { ...validInput, modelName: 'Survey Two', version: 2 },
        ],
      }),
    ).toEqual({
      items: [validInput, { ...validInput, modelName: 'Survey Two', version: 2 }],
    });
  });

  it.each([
    {},
    { items: [] },
    { items: validInput },
    { items: [null] },
    { items: [[validInput]] },
    { items: [{ ...validInput, status: 'ACTIVE' }] },
    { items: [{ ...validInput, weightKg: -1 }] },
    { items: [validInput], status: 'DRAFT' },
  ])('rejects an invalid bulk boundary: %j', (input) => {
    expect(bulkCreateDroneModelDraftsSchema.safeParse(input).success).toBe(false);
  });

  it('accepts the maximum batch and rejects one item beyond it', () => {
    const maximum = Array.from({ length: MAX_BULK_DRONE_MODEL_DRAFTS }, (_, index) => ({
      ...validInput,
      modelName: `Survey ${index + 1}`,
    }));

    expect(bulkCreateDroneModelDraftsSchema.safeParse({ items: maximum }).success).toBe(true);
    expect(
      bulkCreateDroneModelDraftsSchema.safeParse({ items: [...maximum, validInput] }).success,
    ).toBe(false);
  });
});
