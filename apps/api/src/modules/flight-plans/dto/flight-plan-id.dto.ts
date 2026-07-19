import { z } from 'zod';

export const flightPlanIdSchema = z.string().regex(/^[1-9]\d*$/, 'must be a positive numeric ID');

export type FlightPlanId = z.output<typeof flightPlanIdSchema>;
