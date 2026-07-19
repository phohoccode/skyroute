import { z } from 'zod';

export const userDroneIdSchema = z.string().regex(/^[1-9]\d*$/, 'must be a positive numeric ID');

export type UserDroneId = z.output<typeof userDroneIdSchema>;
