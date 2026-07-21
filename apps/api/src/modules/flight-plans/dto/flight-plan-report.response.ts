import type { FlightPlanStatus } from '../entities/flight-plan.enums';

export type FlightPlanReportResponse = Readonly<{
  analysis: Readonly<{
    completedAt: Date | null;
    confidenceLevel: string | null;
    confidenceReasons: readonly string[];
    confidenceScore: number | null;
    id: string;
    isLatestApplicable: boolean;
    isOutdated: boolean;
    ruleSetVersion: string | null;
    safetyScore: number | null;
    safetyStatus: string | null;
  }> | null;
  disclaimers: readonly string[];
  findings: readonly Readonly<{
    actionTarget: Readonly<{
      segmentIndex?: number;
      timelineKey?: string;
      waypointOrder?: number;
    }> | null;
    code: string;
    isBlocker: boolean;
    location: Readonly<{
      segmentIndex?: number;
      timelineKey?: string;
      waypointOrder?: number;
    }> | null;
    message: string;
    recommendation: string | null;
    reasonCode: string;
    severity: string;
    source: string | null;
  }>[];
  plan: Readonly<{
    batteryName: string;
    id: string;
    name: string;
    readyAt: Date | null;
    routeVersion: number;
    scheduledAt: Date;
    status: FlightPlanStatus;
    userDroneName: string;
  }>;
  providers: readonly Readonly<{
    expiresAt: Date | null;
    fetchedAt: Date | null;
    forecastAt: Date | null;
    freshnessStatus: string;
    name: string;
    type: string;
    version: string | null;
  }>[];
  readyEligibility: Readonly<{
    eligible: boolean;
    reasons: readonly string[];
  }>;
}>;
