import { z } from 'zod';

import {
  createFlightPlanSchema,
  waypointInputSchema,
} from '@api/modules/flight-plans/dto/flight-plan.dto';
import { flightPlanIdSchema } from '@api/modules/flight-plans/dto/flight-plan-id.dto';

const templateNameSchema = z
  .string()
  .trim()
  .min(1, 'must not be empty')
  .max(160, 'must contain at most 160 characters');

const templateDescriptionSchema = z
  .string()
  .trim()
  .max(1000, 'must contain at most 1000 characters')
  .transform((value) => (value.length === 0 ? null : value));

export const flightPlanTemplateIdSchema = flightPlanIdSchema;

export const createFlightPlanTemplateSchema = z
  .object({
    sourceFlightPlanId: flightPlanIdSchema,
    name: templateNameSchema,
    description: templateDescriptionSchema.optional(),
  })
  .strict();

export const listFlightPlanTemplatesSchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().min(1).max(160).optional(),
  })
  .strict();

export const updateFlightPlanTemplateSchema = z
  .object({
    name: templateNameSchema.optional(),
    description: z.union([templateDescriptionSchema, z.null()]).optional(),
  })
  .strict()
  .refine((input) => input.name !== undefined || input.description !== undefined, {
    message: 'provide at least one updatable field',
  });

export const useFlightPlanTemplateSchema = createFlightPlanSchema.extend({
  waypoints: z.array(waypointInputSchema).optional(),
});

export type CreateFlightPlanTemplateDto = z.output<typeof createFlightPlanTemplateSchema>;
export type FlightPlanTemplateId = z.output<typeof flightPlanTemplateIdSchema>;
export type ListFlightPlanTemplatesDto = z.output<typeof listFlightPlanTemplatesSchema>;
export type UpdateFlightPlanTemplateDto = z.output<typeof updateFlightPlanTemplateSchema>;
export type UseFlightPlanTemplateDto = z.output<typeof useFlightPlanTemplateSchema>;
