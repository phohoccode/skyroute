import { z } from 'zod';

export const refreshTokenSchema = z
  .object({
    refreshToken: z.string().min(1, 'is required').max(512, 'must be at most 512 characters'),
  })
  .strict();

export type RefreshTokenDto = z.output<typeof refreshTokenSchema>;
