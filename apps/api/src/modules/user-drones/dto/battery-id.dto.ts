import { z } from 'zod';

export const batteryIdSchema = z.string().regex(/^[1-9]\d*$/, 'must be a positive numeric ID');

export type BatteryId = z.output<typeof batteryIdSchema>;
