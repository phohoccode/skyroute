import { z } from 'zod';

import { FlightPlanStatus, WaypointType } from '../entities/flight-plan.enums';
import { FLIGHT_PLAN_RESERVE_PERCENT } from '../flight-plan-reserve.constants';
import { WAYPOINT_VALIDATION_LIMITS } from '../waypoint-validation.constants';

const numericIdSchema = z.string().regex(/^[1-9]\d*$/, 'must be a positive numeric ID');

function hasAtMostDecimalPlaces(value: number, places: number): boolean {
  const multiplier = 10 ** places;

  return (
    Math.abs(value * multiplier - Math.round(value * multiplier)) < Number.EPSILON * multiplier
  );
}

const nameSchema = z
  .string()
  .trim()
  .min(1, 'must not be empty')
  .max(160, 'must contain at most 160 characters');

const scheduledAtSchema = z.string().datetime({ offset: true });

const reservePercentSchema = z
  .number()
  .finite()
  .min(FLIGHT_PLAN_RESERVE_PERCENT.minimum, 'must be at least 0')
  .max(FLIGHT_PLAN_RESERVE_PERCENT.maximum, 'must be at most 100')
  .refine(
    (value) => hasAtMostDecimalPlaces(value, FLIGHT_PLAN_RESERVE_PERCENT.maximumDecimalPlaces),
    'must contain at most 2 decimal places',
  );

const routeVersionSchema = z.number().int().min(0).max(2_147_483_647);

const altitudeMetersSchema = z
  .number()
  .finite()
  .min(WAYPOINT_VALIDATION_LIMITS.altitudeMeters.minimum, 'must be at least 0 meters')
  .max(WAYPOINT_VALIDATION_LIMITS.altitudeMeters.maximum, 'must be at most 10000 meters')
  .refine((value) => hasAtMostDecimalPlaces(value, 3), 'must contain at most 3 decimal places');

const speedMpsSchema = z
  .number()
  .finite()
  .positive('must be greater than 0')
  .max(WAYPOINT_VALIDATION_LIMITS.speedMps.maximum, 'must be at most 200 m/s')
  .refine((value) => hasAtMostDecimalPlaces(value, 3), 'must contain at most 3 decimal places');

const hoverSecondsSchema = z
  .number()
  .finite()
  .min(WAYPOINT_VALIDATION_LIMITS.hoverSeconds.minimum, 'must be at least 0 seconds')
  .max(WAYPOINT_VALIDATION_LIMITS.hoverSeconds.maximum, 'must be at most 86400 seconds')
  .refine((value) => hasAtMostDecimalPlaces(value, 2), 'must contain at most 2 decimal places');

export const createFlightPlanSchema = z
  .object({
    name: nameSchema,
    userDroneId: numericIdSchema,
    batteryId: numericIdSchema,
    scheduledAt: scheduledAtSchema,
    reservePercent: reservePercentSchema.optional(),
  })
  .strict();

export const listFlightPlansSchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().min(1).max(160).optional(),
    status: z.nativeEnum(FlightPlanStatus).optional(),
  })
  .strict();

export const updateFlightPlanSchema = z
  .object({
    name: nameSchema.optional(),
    userDroneId: numericIdSchema.optional(),
    batteryId: numericIdSchema.optional(),
    scheduledAt: scheduledAtSchema.optional(),
    reservePercent: reservePercentSchema.optional(),
    expectedRouteVersion: routeVersionSchema.optional(),
  })
  .strict()
  .superRefine((input, context) => {
    const changesAnalysisInput =
      input.userDroneId !== undefined ||
      input.batteryId !== undefined ||
      input.scheduledAt !== undefined ||
      input.reservePercent !== undefined;

    if (input.name === undefined && !changesAnalysisInput) {
      context.addIssue({ code: 'custom', message: 'provide at least one updatable field' });
    }

    if (changesAnalysisInput && input.expectedRouteVersion === undefined) {
      context.addIssue({
        code: 'custom',
        message: 'expectedRouteVersion is required when changing analysis input',
        path: ['expectedRouteVersion'],
      });
    }

    if (!changesAnalysisInput && input.expectedRouteVersion !== undefined) {
      context.addIssue({
        code: 'custom',
        message: 'expectedRouteVersion is only used when changing analysis input',
        path: ['expectedRouteVersion'],
      });
    }
  });

export const waypointInputSchema = z
  .object({
    order: z.number().int().min(0).max(2_147_483_647),
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
    altitudeMeters: altitudeMetersSchema,
    speedMps: speedMpsSchema,
    hoverSeconds: hoverSecondsSchema,
    type: z.nativeEnum(WaypointType),
  })
  .strict();

export const replaceWaypointsSchema = z
  .object({
    expectedRouteVersion: routeVersionSchema,
    waypoints: z.array(waypointInputSchema),
  })
  .strict()
  .superRefine((input, context) => {
    const orders = new Set<number>();

    for (const waypoint of input.waypoints) {
      if (orders.has(waypoint.order)) {
        context.addIssue({
          code: 'custom',
          message: 'waypoint order must be unique',
          path: ['waypoints'],
        });
      }
      orders.add(waypoint.order);
    }

    const ordered = [...orders].toSorted((left, right) => left - right);
    for (const [index, order] of ordered.entries()) {
      if (order !== index) {
        context.addIssue({
          code: 'custom',
          message: 'waypoint order must be contiguous and zero-based',
          path: ['waypoints'],
        });
        return;
      }
    }
  });

export type CreateFlightPlanDto = z.output<typeof createFlightPlanSchema>;
export type ListFlightPlansDto = z.output<typeof listFlightPlansSchema>;
export type UpdateFlightPlanDto = z.output<typeof updateFlightPlanSchema>;
export type ReplaceWaypointsDto = z.output<typeof replaceWaypointsSchema>;
export type WaypointInputDto = z.output<typeof waypointInputSchema>;

export const replaceWaypointsExpectedRouteVersionSchema = z
  .object({ expectedRouteVersion: routeVersionSchema })
  .passthrough();

export const markFlightPlanReadySchema = z
  .object({
    analysisId: numericIdSchema,
    expectedInputHash: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    expectedRouteVersion: routeVersionSchema,
  })
  .strict();

export const flightPlanReportQuerySchema = z
  .object({ analysisId: numericIdSchema.optional() })
  .strict();

export type MarkFlightPlanReadyDto = z.output<typeof markFlightPlanReadySchema>;
export type FlightPlanReportQueryDto = z.output<typeof flightPlanReportQuerySchema>;
