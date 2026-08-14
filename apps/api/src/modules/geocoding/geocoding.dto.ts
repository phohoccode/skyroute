import { z } from 'zod';

const optionalCoordinate = (minimum: number, maximum: number) =>
  z.preprocess(
    (value) => (value === '' || value === undefined ? undefined : value),
    z.coerce.number().finite().min(minimum).max(maximum).optional(),
  );

export const geocodingSearchQuerySchema = z
  .object({
    country: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z]{2}$/)
      .optional(),
    lat: optionalCoordinate(-90, 90),
    limit: z.coerce.number().int().min(1).max(8).default(5),
    lng: optionalCoordinate(-180, 180),
    q: z
      .string()
      .trim()
      .min(3)
      .max(120)
      .refine(
        (value) => !/[\u0000-\u001f\u007f]/.test(value),
        'must not contain control characters',
      )
      .transform((value) => value.replace(/\s+/g, ' ')),
  })
  .superRefine((value, context) => {
    if ((value.lat === undefined) === (value.lng === undefined)) return;
    context.addIssue({
      code: 'custom',
      message: 'lat and lng must be provided together',
      path: [value.lat === undefined ? 'lat' : 'lng'],
    });
  });

export type GeocodingSearchQuery = z.infer<typeof geocodingSearchQuerySchema>;
