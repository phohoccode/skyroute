import { z } from 'zod';

const positiveSpecification = (maximum: number) =>
  z.number().finite().positive('must be greater than 0').max(maximum, `must be at most ${maximum}`);

export const customDroneSpecsSchema = z
  .object({
    weightKg: positiveSpecification(100),
    cruiseSpeedMps: positiveSpecification(100),
    maxSpeedMps: positiveSpecification(200),
    maxWindSpeedMps: z.number().finite().min(0, 'must be at least 0').max(100),
    nominalFlightMinutes: positiveSpecification(480),
  })
  .strict()
  .superRefine((specs, context) => {
    if (specs.maxSpeedMps < specs.cruiseSpeedMps) {
      context.addIssue({
        code: 'custom',
        message: 'must be greater than or equal to cruiseSpeedMps',
        path: ['maxSpeedMps'],
      });
    }
  });

export type CustomDroneSpecsDto = z.output<typeof customDroneSpecsSchema>;
