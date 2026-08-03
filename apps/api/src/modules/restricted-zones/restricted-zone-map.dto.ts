import { z } from 'zod';

const longitude = z.coerce.number().finite().min(-180).max(180);
const latitude = z.coerce.number().finite().min(-90).max(90);

export const restrictedZoneMapQuerySchema = z
  .object({
    east: longitude,
    effectiveAt: z.string().datetime({ offset: true }),
    north: latitude,
    south: latitude,
    west: longitude,
  })
  .strict()
  .superRefine((value, context) => {
    if (value.west >= value.east) {
      context.addIssue({
        code: 'custom',
        message: 'West must be less than east.',
        path: ['east'],
      });
    }
    if (value.south >= value.north) {
      context.addIssue({
        code: 'custom',
        message: 'South must be less than north.',
        path: ['north'],
      });
    }
  });

export type RestrictedZoneMapQuery = z.output<typeof restrictedZoneMapQuerySchema>;
