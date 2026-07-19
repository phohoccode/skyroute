import { z } from 'zod';

import { passwordSchema } from './register.dto';

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'is required').max(128, 'must be at most 128 characters'),
    newPassword: passwordSchema,
  })
  .strict();

export type ChangePasswordDto = z.output<typeof changePasswordSchema>;
