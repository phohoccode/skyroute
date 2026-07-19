import { z } from 'zod';

const decimalNumber = (minimum: number, maximum: number, label: string) =>
  z
    .number({ error: `${label} is required.` })
    .finite(`${label} must be a number.`)
    .min(minimum, `${label} must be at least ${minimum}.`)
    .max(maximum, `${label} must be at most ${maximum}.`);

const requiredName = z
  .string()
  .trim()
  .min(1, 'Name is required.')
  .max(120, 'Name must contain at most 120 characters.');

export const droneFormSchema = z
  .object({
    mode: z.enum(['STANDARD', 'CUSTOM']),
    displayName: requiredName,
    droneModelId: z.string(),
    weightKg: decimalNumber(0.001, 100, 'Weight'),
    cruiseSpeedMps: decimalNumber(0.001, 100, 'Cruise speed'),
    maxSpeedMps: decimalNumber(0.001, 200, 'Maximum speed'),
    maxWindSpeedMps: decimalNumber(0, 100, 'Maximum wind speed'),
    nominalFlightMinutes: decimalNumber(0.001, 480, 'Nominal flight time'),
  })
  .superRefine((value, context) => {
    if (value.mode === 'STANDARD' && !/^[1-9]\d*$/.test(value.droneModelId)) {
      context.addIssue({
        code: 'custom',
        message: 'Select an active drone model.',
        path: ['droneModelId'],
      });
    }

    if (value.mode === 'CUSTOM' && value.maxSpeedMps < value.cruiseSpeedMps) {
      context.addIssue({
        code: 'custom',
        message: 'Maximum speed must be greater than or equal to cruise speed.',
        path: ['maxSpeedMps'],
      });
    }
  });

export const batteryFormSchema = z.object({
  userDroneId: z.string().regex(/^[1-9]\d*$/, 'Select an active drone.'),
  name: requiredName,
  capacityMilliampHours: decimalNumber(0.001, 10_000_000, 'Nominal capacity').refine(
    (value) => Number.isInteger(value * 1_000),
    'Nominal capacity can contain at most 3 decimal places.',
  ),
  healthPercent: decimalNumber(0, 100, 'Battery health').refine(
    (value) => Number.isInteger(value * 100),
    'Battery health can contain at most 2 decimal places.',
  ),
  cycleCount: z
    .number()
    .int('Cycle count must be a whole number.')
    .min(0, 'Cycle count cannot be negative.')
    .max(1_000_000, 'Cycle count must be at most 1000000.')
    .optional(),
});
