import { z } from 'zod';

export const passwordSchema = z
  .string()
  .min(12, 'must contain at least 12 characters')
  .max(128, 'must contain at most 128 characters')
  .refine((value) => value.trim().length > 0, 'must not contain only whitespace');

export const registerSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email('must be a valid email address')
      .max(320, 'must contain at most 320 characters')
      .transform((value) => value.toLowerCase()),
    password: passwordSchema,
    displayName: z
      .string()
      .trim()
      .min(1, 'must not be empty')
      .max(120, 'must contain at most 120 characters'),
  })
  .strict();

export type RegisterDto = z.output<typeof registerSchema>;
