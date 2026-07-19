import { z } from 'zod';

const normalizedEmailSchema = z
  .string()
  .trim()
  .email('must be a valid email address')
  .max(320, 'must be at most 320 characters')
  .transform((value) => value.toLowerCase());

export const loginSchema = z
  .object({
    email: normalizedEmailSchema,
    password: z.string().min(1, 'is required').max(128, 'must be at most 128 characters'),
  })
  .strict();

export type LoginDto = z.output<typeof loginSchema>;
