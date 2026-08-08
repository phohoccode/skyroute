import { describe, expect, it } from 'vitest';

import {
  createFlightPlanTemplateSchema,
  listFlightPlanTemplatesSchema,
  updateFlightPlanTemplateSchema,
  useFlightPlanTemplateSchema,
} from '@api/modules/flight-plan-templates/dto/flight-plan-template.dto';

describe('flight plan template DTOs', () => {
  it('accepts only owner-independent snapshot metadata', () => {
    expect(
      createFlightPlanTemplateSchema.parse({
        sourceFlightPlanId: '10',
        name: '  Khảo sát tuyến A  ',
        description: '  Bay kiểm tra định kỳ  ',
      }),
    ).toEqual({
      sourceFlightPlanId: '10',
      name: 'Khảo sát tuyến A',
      description: 'Bay kiểm tra định kỳ',
    });
    expect(
      createFlightPlanTemplateSchema.safeParse({
        sourceFlightPlanId: '10',
        name: 'Mẫu',
        ownerId: '99',
      }).success,
    ).toBe(false);
  });

  it('normalizes an empty description and limits metadata', () => {
    expect(
      createFlightPlanTemplateSchema.parse({
        sourceFlightPlanId: '10',
        name: 'Mẫu',
        description: '   ',
      }).description,
    ).toBeNull();
    expect(
      createFlightPlanTemplateSchema.safeParse({
        sourceFlightPlanId: '10',
        name: 'Mẫu',
        description: 'x'.repeat(1001),
      }).success,
    ).toBe(false);
  });

  it('requires a metadata update and supports clearing the description', () => {
    expect(updateFlightPlanTemplateSchema.safeParse({}).success).toBe(false);
    expect(updateFlightPlanTemplateSchema.parse({ description: null })).toEqual({
      description: null,
    });
  });

  it('applies bounded private-list pagination', () => {
    expect(listFlightPlanTemplatesSchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(listFlightPlanTemplatesSchema.safeParse({ pageSize: 101 }).success).toBe(false);
  });

  it('reuses the current Flight Plan device and schedule contract', () => {
    expect(
      useFlightPlanTemplateSchema.safeParse({
        name: 'Kế hoạch từ mẫu',
        userDroneId: '1',
        batteryId: '2',
        scheduledAt: '2030-01-01T10:00:00.000Z',
        reservePercent: 25,
      }).success,
    ).toBe(true);
    expect(
      useFlightPlanTemplateSchema.safeParse({
        name: 'Kế hoạch từ mẫu',
        userDroneId: '1',
        batteryId: '2',
        scheduledAt: 'invalid',
      }).success,
    ).toBe(false);
  });
});
