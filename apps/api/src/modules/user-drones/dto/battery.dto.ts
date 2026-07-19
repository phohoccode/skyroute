import { z } from 'zod';

const batteryNameSchema = z
  .string()
  .trim()
  .min(1, 'must not be empty')
  .max(120, 'must contain at most 120 characters');

function hasAtMostDecimalPlaces(value: number, places: number): boolean {
  const multiplier = 10 ** places;

  return (
    Math.abs(value * multiplier - Math.round(value * multiplier)) < Number.EPSILON * multiplier
  );
}

const capacityMilliampHoursSchema = z
  .number()
  .finite()
  .positive('must be greater than 0')
  .max(10_000_000, 'must be at most 10000000')
  .refine((value) => hasAtMostDecimalPlaces(value, 3), 'must contain at most 3 decimal places');

const healthPercentSchema = z
  .number()
  .finite()
  .min(0, 'must be at least 0')
  .max(100, 'must be at most 100')
  .refine((value) => hasAtMostDecimalPlaces(value, 2), 'must contain at most 2 decimal places');

const cycleCountSchema = z.number().int().min(0).max(1_000_000);

export const createBatterySchema = z
  .object({
    name: batteryNameSchema,
    capacityMilliampHours: capacityMilliampHoursSchema,
    healthPercent: healthPercentSchema.optional(),
    cycleCount: cycleCountSchema.optional(),
  })
  .strict();

export const updateBatterySchema = z
  .object({
    name: batteryNameSchema.optional(),
    capacityMilliampHours: capacityMilliampHoursSchema.optional(),
    healthPercent: healthPercentSchema.optional(),
    cycleCount: cycleCountSchema.optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if (
      input.name === undefined &&
      input.capacityMilliampHours === undefined &&
      input.healthPercent === undefined &&
      input.cycleCount === undefined
    ) {
      context.addIssue({ code: 'custom', message: 'provide at least one updatable field' });
    }
  });

export type CreateBatteryDto = z.output<typeof createBatterySchema>;
export type UpdateBatteryDto = z.output<typeof updateBatterySchema>;
