import type {
  FlightPlanTemplateModerationAction,
  FlightPlanTemplateReportReason,
  FlightPlanTemplateReportStatus,
  FlightPlanTemplateReportTargetType,
  FlightPlanTemplateReviewModerationStatus,
  FlightPlanTemplateStatus,
} from '../entities/flight-plan-template.enums';

export type FlightPlanTemplateReportCreatedResponse = Readonly<{
  id: string;
  status: FlightPlanTemplateReportStatus;
  createdAt: Date;
}>;

export type AdminTemplateReportItemResponse = Readonly<{
  id: string;
  targetType: FlightPlanTemplateReportTargetType;
  targetId: string;
  targetAvailable: boolean;
  targetName: string | null;
  targetStatus: FlightPlanTemplateStatus | FlightPlanTemplateReviewModerationStatus | null;
  targetChanged: boolean;
  targetUpdatedAt: Date | null;
  reason: FlightPlanTemplateReportReason;
  status: FlightPlanTemplateReportStatus;
  reporter: Readonly<{ id: string; displayName: string }>;
  details: string | null;
  createdAt: Date;
  resolvedAt: Date | null;
  resolutionAction: FlightPlanTemplateModerationAction | null;
  resolutionReason: string | null;
  moderatorNote: string | null;
  openReportCount: number;
}>;

export type AdminTemplateReportListResponse = Readonly<{
  items: readonly AdminTemplateReportItemResponse[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}>;
