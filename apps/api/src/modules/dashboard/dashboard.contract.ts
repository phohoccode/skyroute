import type { FlightAnalysisStatus } from '@api/modules/analyses/entities/analysis.enums';
import type { FlightPlanStatus } from '@api/modules/flight-plans/entities/flight-plan.enums';
import type { UserRole } from '@api/modules/users/entities/user.enums';

export type DashboardAlertSeverity = 'BLOCKING' | 'INFO' | 'WARNING';

export type DashboardAlert = Readonly<{
  basis: string;
  code:
    | 'ANALYSIS_FAILED'
    | 'ANALYSIS_INPUT_STALE'
    | 'BLOCKING_FINDINGS'
    | 'DRONE_MISSING_BATTERY'
    | 'DRAFT_PLAN_INCOMPLETE'
    | 'HISTORICAL_POLICY_VERSION'
    | 'LOW_BATTERY_HEALTH'
    | 'NO_ACTIVE_DRONE'
    | 'PROVIDER_DATA_OUTDATED'
    | 'UPCOMING_PLAN_NOT_READY';
  cta: Readonly<{ href: string; label: string }>;
  description: string;
  dismissible: false;
  generatedAt: Date;
  relatedEntity: Readonly<{
    id: string | null;
    type: 'BATTERY' | 'DRONE' | 'FLIGHT_PLAN' | 'WORKSPACE';
  }>;
  severity: DashboardAlertSeverity;
  title: string;
}>;

export type DashboardRecentPlan = Readonly<{
  action: Readonly<{ href: string; label: string }>;
  analysis: Readonly<{
    blockerCount: number;
    failureCode: string | null;
    id: string;
    progressPercent: number;
    safetyStatus: 'BLOCKED' | 'READY_CANDIDATE' | 'WARNING' | null;
    status: FlightAnalysisStatus;
  }> | null;
  dataState: 'CURRENT' | 'NOT_ANALYZED' | 'OUTDATED_PROVIDER_DATA' | 'STALE_INPUT';
  id: string;
  name: string;
  scheduledAt: Date;
  selectedDrone: Readonly<{ displayName: string; id: string }>;
  status: FlightPlanStatus;
  updatedAt: Date;
}>;

export type DashboardResponse = Readonly<{
  alerts: readonly DashboardAlert[];
  currentUser: Readonly<{
    displayName: string;
    id: string;
    role: UserRole;
  }>;
  droneSummary: Readonly<{
    activeBatteryCount: number;
    activeDroneCount: number;
    customConfigurationCount: number;
    dronesMissingBatteryCount: number;
    lowHealthBatteryCount: number;
    recentDrones: readonly Readonly<{
      activeBatteryCount: number;
      configurationLabel: string;
      displayName: string;
      id: string;
      source: 'CUSTOM' | 'STANDARD';
    }>[];
    standardConfigurationCount: number;
  }>;
  generatedAt: Date;
  policyVersion: string;
  quickActions: readonly Readonly<{
    code:
      'ADD_DRONE' | 'CONTINUE_DRAFT' | 'CREATE_FLIGHT_PLAN' | 'VIEW_DRONES' | 'VIEW_FLIGHT_PLANS';
    enabled: boolean;
    href: string;
    label: string;
    reason: string | null;
  }>[];
  recentPlans: readonly DashboardRecentPlan[];
}>;
