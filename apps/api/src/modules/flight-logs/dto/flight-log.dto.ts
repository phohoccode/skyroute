import { z } from 'zod';

import {
  FlightLogProcessingStatus,
  FlightLogQualityStatus,
  FlightLogSourceType,
} from '../entities/flight-log.enums';

const numericIdSchema = z.string().regex(/^[1-9]\d*$/, 'must be a positive numeric ID');
const timestampSchema = z.string().datetime({ offset: true });
const decimal = (minimum: number, maximum: number, places: number) =>
  z
    .number()
    .finite()
    .min(minimum)
    .max(maximum)
    .refine((value) => {
      const multiplier = 10 ** places;
      return (
        Math.abs(value * multiplier - Math.round(value * multiplier)) < Number.EPSILON * multiplier
      );
    }, `must have at most ${places} decimal places`);
const durationSchema = decimal(0.001, 9_999_999_999.999, 3);
const distanceSchema = decimal(0, 9_999_999_999.999, 3);
const percentageSchema = decimal(0, 100, 2);
const titleSchema = z.string().trim().min(1).max(160);
const notesSchema = z.string().trim().max(4_000);

export const createFlightLogSchema = z
  .object({
    flightPlanId: numericIdSchema,
    analysisId: numericIdSchema.nullable().optional(),
    title: titleSchema,
    startedAt: timestampSchema,
    endedAt: timestampSchema.optional(),
    actualDurationSeconds: durationSchema.optional(),
    actualDistanceMeters: distanceSchema.optional(),
    actualBatteryStartPercent: percentageSchema.optional(),
    actualBatteryEndPercent: percentageSchema.optional(),
    actualBatteryConsumedPercent: percentageSchema.optional(),
    notes: notesSchema.optional(),
  })
  .strict();

export const updateFlightLogSchema = z
  .object({
    analysisId: numericIdSchema.nullable().optional(),
    flightPlanId: numericIdSchema.optional(),
    title: titleSchema.optional(),
    startedAt: timestampSchema.optional(),
    endedAt: timestampSchema.nullable().optional(),
    actualDurationSeconds: durationSchema.nullable().optional(),
    actualDistanceMeters: distanceSchema.nullable().optional(),
    actualBatteryStartPercent: percentageSchema.nullable().optional(),
    actualBatteryEndPercent: percentageSchema.nullable().optional(),
    actualBatteryConsumedPercent: percentageSchema.nullable().optional(),
    notes: notesSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'provide at least one updatable field');

export const flightLogIdSchema = z.object({ id: numericIdSchema }).strict();
export const listFlightLogsSchema = z
  .object({
    flightPlanId: numericIdSchema.optional(),
    processingStatus: z.nativeEnum(FlightLogProcessingStatus).optional(),
    qualityStatus: z.nativeEnum(FlightLogQualityStatus).optional(),
    search: z.string().trim().min(1).max(160).optional(),
    sourceType: z.nativeEnum(FlightLogSourceType).optional(),
    from: timestampSchema.optional(),
    to: timestampSchema.optional(),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.from !== undefined &&
      value.to !== undefined &&
      new Date(value.to) < new Date(value.from)
    ) {
      context.addIssue({ code: 'custom', message: 'to must not precede from', path: ['to'] });
    }
  });
export const markFlightLogInvalidSchema = z
  .object({
    reasonCode: z.enum(['USER_REPORTED_INACCURATE', 'MANUAL_DATA_DISPUTED']),
    notes: notesSchema.optional(),
  })
  .strict();

export type CreateFlightLogDto = z.output<typeof createFlightLogSchema>;
export type UpdateFlightLogDto = z.output<typeof updateFlightLogSchema>;
export type FlightLogId = z.output<typeof flightLogIdSchema>['id'];
export type ListFlightLogsDto = z.output<typeof listFlightLogsSchema>;
export type MarkFlightLogInvalidDto = z.output<typeof markFlightLogInvalidSchema>;
