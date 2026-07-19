import { z } from 'zod';

export const updateProfileSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(1, 'must not be empty')
      .max(120, 'must contain at most 120 characters'),
  })
  .strict();

export type UpdateProfileDto = z.output<typeof updateProfileSchema>;
