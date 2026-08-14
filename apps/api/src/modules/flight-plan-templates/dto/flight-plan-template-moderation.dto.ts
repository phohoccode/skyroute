import { z } from 'zod';

import { flightPlanIdSchema } from '@api/modules/flight-plans/dto/flight-plan-id.dto';

import {
  FlightPlanTemplateReportReason,
  FlightPlanTemplateReportStatus,
  FlightPlanTemplateReportTargetType,
} from '../entities/flight-plan-template.enums';

const detailsSchema = z
  .string()
  .trim()
  .max(1000)
  .transform((value) => (value.length === 0 ? null : value));

function reportSchema(
  reasons: readonly [FlightPlanTemplateReportReason, ...FlightPlanTemplateReportReason[]],
) {
  return z
    .object({ reason: z.enum(reasons), details: detailsSchema.nullable().optional() })
    .strict()
    .superRefine((value, context) => {
      if (value.reason === FlightPlanTemplateReportReason.OTHER && value.details == null) {
        context.addIssue({
          code: 'custom',
          message: 'details are required for OTHER',
          path: ['details'],
        });
      }
    });
}

export const reportTemplateSchema = reportSchema([
  FlightPlanTemplateReportReason.SPAM,
  FlightPlanTemplateReportReason.MISLEADING_INFORMATION,
  FlightPlanTemplateReportReason.PRIVACY,
  FlightPlanTemplateReportReason.INTELLECTUAL_PROPERTY,
  FlightPlanTemplateReportReason.INAPPROPRIATE_CONTENT,
  FlightPlanTemplateReportReason.SAFETY_OR_LEGAL_MISREPRESENTATION,
  FlightPlanTemplateReportReason.OTHER,
]);

export const reportReviewSchema = reportSchema([
  FlightPlanTemplateReportReason.SPAM,
  FlightPlanTemplateReportReason.HARASSMENT_OR_ABUSE,
  FlightPlanTemplateReportReason.PERSONAL_INFORMATION,
  FlightPlanTemplateReportReason.OFF_TOPIC,
  FlightPlanTemplateReportReason.INAPPROPRIATE_CONTENT,
  FlightPlanTemplateReportReason.SAFETY_OR_LEGAL_MISREPRESENTATION,
  FlightPlanTemplateReportReason.OTHER,
]);

export const listTemplateReportsSchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    status: z.nativeEnum(FlightPlanTemplateReportStatus).optional(),
    targetType: z.nativeEnum(FlightPlanTemplateReportTargetType).optional(),
    reason: z.nativeEnum(FlightPlanTemplateReportReason).optional(),
  })
  .strict();

const moderationTextSchema = z.string().trim().min(1).max(500);
export const moderationActionSchema = z
  .object({
    expectedUpdatedAt: z.string().datetime({ offset: true }),
    reason: moderationTextSchema,
    note: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();

export const dismissReportSchema = z
  .object({ reason: moderationTextSchema, note: z.string().trim().max(1000).nullable().optional() })
  .strict();

export const templateReportIdSchema = flightPlanIdSchema;
export const templateReviewIdSchema = flightPlanIdSchema;

export type ReportTemplateDto = z.output<typeof reportTemplateSchema>;
export type ReportReviewDto = z.output<typeof reportReviewSchema>;
export type ListTemplateReportsDto = z.output<typeof listTemplateReportsSchema>;
export type ModerationActionDto = z.output<typeof moderationActionSchema>;
export type DismissReportDto = z.output<typeof dismissReportSchema>;
