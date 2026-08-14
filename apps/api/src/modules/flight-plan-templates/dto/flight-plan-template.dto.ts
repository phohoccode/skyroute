import { z } from 'zod';

import {
  createFlightPlanSchema,
  waypointInputSchema,
} from '@api/modules/flight-plans/dto/flight-plan.dto';
import { flightPlanIdSchema } from '@api/modules/flight-plans/dto/flight-plan-id.dto';

import {
  FlightPlanTemplateCategory,
  FlightPlanTemplateDiscoverySort,
  FlightPlanTemplatePoiType,
} from '../entities/flight-plan-template.enums';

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
export const flightPlanTemplateVersionIdSchema = flightPlanIdSchema;
export const flightPlanTemplateWaypointIdSchema = flightPlanIdSchema;
export const flightPlanTemplateMediaIdSchema = flightPlanIdSchema;

export const putFlightPlanTemplateRatingSchema = z
  .object({
    reviewBody: z
      .union([
        z
          .string()
          .trim()
          .max(1500, 'must contain at most 1500 characters')
          .transform((value) => (value.length === 0 ? null : value)),
        z.null(),
      ])
      .optional(),
    score: z.number().int().min(1).max(5),
    templateVersionId: flightPlanTemplateVersionIdSchema.optional(),
  })
  .strict();

export const listFlightPlanTemplateReviewsSchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
    sort: z.enum(['NEWEST', 'OLDEST']).default('NEWEST'),
  })
  .strict();

const templateMediaAltTextSchema = z.string().trim().min(1).max(300);
const templateMediaCaptionSchema = z
  .string()
  .trim()
  .max(1000)
  .transform((value) => (value.length === 0 ? null : value));

export const uploadFlightPlanTemplateMediaSchema = z
  .object({
    altText: templateMediaAltTextSchema,
    caption: templateMediaCaptionSchema.optional(),
  })
  .strict();

export const updateFlightPlanTemplateMediaSchema = z
  .object({
    altText: templateMediaAltTextSchema.optional(),
    caption: z.union([templateMediaCaptionSchema, z.null()]).optional(),
  })
  .strict()
  .refine((value) => value.altText !== undefined || value.caption !== undefined, {
    message: 'provide at least one updatable field',
  });

export const setFlightPlanTemplateCoverSchema = z
  .object({ mediaId: flightPlanTemplateMediaIdSchema })
  .strict();

export const reorderFlightPlanTemplateMediaSchema = z
  .object({ mediaIds: z.array(flightPlanTemplateMediaIdSchema).min(1).max(20) })
  .strict()
  .refine((value) => new Set(value.mediaIds).size === value.mediaIds.length, {
    message: 'mediaIds must not contain duplicates',
    path: ['mediaIds'],
  });

const flightPlanTemplatePoiSchema = z
  .object({
    type: z.nativeEnum(FlightPlanTemplatePoiType),
    title: z.string().trim().min(1, 'must not be empty').max(160),
    description: z
      .string()
      .trim()
      .max(1000)
      .transform((value) => (value.length === 0 ? null : value))
      .optional(),
  })
  .strict();

export const updateFlightPlanTemplateWaypointPoiSchema = z
  .object({ poi: z.union([flightPlanTemplatePoiSchema, z.null()]) })
  .strict();

export const createFlightPlanTemplateSchema = z
  .object({
    category: z.nativeEnum(FlightPlanTemplateCategory).default(FlightPlanTemplateCategory.OTHER),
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

const optionalDiscoveryNumber = (maximum: number) =>
  z.preprocess(
    (value) => (value === '' || value === undefined ? undefined : value),
    z.coerce.number().finite().min(0).max(maximum).optional(),
  );

export const discoverFlightPlanTemplatesSchema = z
  .object({
    category: z.nativeEnum(FlightPlanTemplateCategory).optional(),
    maxDistanceMeters: optionalDiscoveryNumber(100_000_000),
    maxDurationSeconds: optionalDiscoveryNumber(31_536_000),
    minDistanceMeters: optionalDiscoveryNumber(100_000_000),
    minDurationSeconds: optionalDiscoveryNumber(31_536_000),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    q: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .transform((value) => value.replace(/\s+/g, ' '))
      .optional(),
    sort: z
      .nativeEnum(FlightPlanTemplateDiscoverySort)
      .default(FlightPlanTemplateDiscoverySort.NEWEST),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.minDistanceMeters !== undefined &&
      value.maxDistanceMeters !== undefined &&
      value.minDistanceMeters > value.maxDistanceMeters
    ) {
      context.addIssue({
        code: 'custom',
        message: 'minimum distance must not exceed maximum distance',
        path: ['minDistanceMeters'],
      });
    }
    if (
      value.minDurationSeconds !== undefined &&
      value.maxDurationSeconds !== undefined &&
      value.minDurationSeconds > value.maxDurationSeconds
    ) {
      context.addIssue({
        code: 'custom',
        message: 'minimum duration must not exceed maximum duration',
        path: ['minDurationSeconds'],
      });
    }
  });

export const updateFlightPlanTemplateSchema = z
  .object({
    category: z.nativeEnum(FlightPlanTemplateCategory).optional(),
    name: templateNameSchema.optional(),
    description: z.union([templateDescriptionSchema, z.null()]).optional(),
  })
  .strict()
  .refine(
    (input) =>
      input.category !== undefined || input.name !== undefined || input.description !== undefined,
    {
      message: 'provide at least one updatable field',
    },
  );

export const useFlightPlanTemplateSchema = createFlightPlanSchema.extend({
  waypoints: z.array(waypointInputSchema).optional(),
});

export const createFlightPlanTemplateVersionSchema = z
  .object({ sourceFlightPlanId: flightPlanIdSchema })
  .strict();

export type CreateFlightPlanTemplateVersionDto = z.output<
  typeof createFlightPlanTemplateVersionSchema
>;
export type CreateFlightPlanTemplateDto = z.output<typeof createFlightPlanTemplateSchema>;
export type DiscoverFlightPlanTemplatesDto = z.output<typeof discoverFlightPlanTemplatesSchema>;
export type FlightPlanTemplateId = z.output<typeof flightPlanTemplateIdSchema>;
export type FlightPlanTemplateVersionId = z.output<typeof flightPlanTemplateVersionIdSchema>;
export type FlightPlanTemplateWaypointId = z.output<typeof flightPlanTemplateWaypointIdSchema>;
export type FlightPlanTemplateMediaId = z.output<typeof flightPlanTemplateMediaIdSchema>;
export type PutFlightPlanTemplateRatingDto = z.output<typeof putFlightPlanTemplateRatingSchema>;
export type ListFlightPlanTemplateReviewsDto = z.output<typeof listFlightPlanTemplateReviewsSchema>;
export type ListFlightPlanTemplatesDto = z.output<typeof listFlightPlanTemplatesSchema>;
export type UpdateFlightPlanTemplateDto = z.output<typeof updateFlightPlanTemplateSchema>;
export type UseFlightPlanTemplateDto = z.output<typeof useFlightPlanTemplateSchema>;
export type UpdateFlightPlanTemplateWaypointPoiDto = z.output<
  typeof updateFlightPlanTemplateWaypointPoiSchema
>;
export type UploadFlightPlanTemplateMediaDto = z.output<typeof uploadFlightPlanTemplateMediaSchema>;
export type UpdateFlightPlanTemplateMediaDto = z.output<typeof updateFlightPlanTemplateMediaSchema>;
export type SetFlightPlanTemplateCoverDto = z.output<typeof setFlightPlanTemplateCoverSchema>;
export type ReorderFlightPlanTemplateMediaDto = z.output<
  typeof reorderFlightPlanTemplateMediaSchema
>;
