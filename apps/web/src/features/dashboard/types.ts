export type DashboardAlertSeverity = 'BLOCKING' | 'INFO' | 'WARNING';

export type DashboardAlert = Readonly<{
  basis: string;
  code: string;
  cta: Readonly<{ href: string; label: string }>;
  description: string;
  dismissible: false;
  generatedAt: string;
  relatedEntity: Readonly<{
    id: string | null;
    type: 'BATTERY' | 'DRONE' | 'FLIGHT_PLAN' | 'WORKSPACE';
  }>;
  severity: DashboardAlertSeverity;
  title: string;
}>;

export type DashboardResponse = Readonly<{
  alerts: readonly DashboardAlert[];
  currentUser: Readonly<{ displayName: string; id: string; role: 'ADMIN' | 'USER' }>;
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
  generatedAt: string;
  policyVersion: string;
  quickActions: readonly Readonly<{
    code: string;
    enabled: boolean;
    href: string;
    label: string;
    reason: string | null;
  }>[];
  recentPlans: readonly Readonly<{
    action: Readonly<{ href: string; label: string }>;
    analysis: Readonly<{
      blockerCount: number;
      failureCode: string | null;
      id: string;
      progressPercent: number;
      safetyStatus: 'BLOCKED' | 'READY_CANDIDATE' | 'WARNING' | null;
      status: 'COMPLETED' | 'FAILED' | 'QUEUED' | 'RUNNING';
    }> | null;
    dataState: 'CURRENT' | 'NOT_ANALYZED' | 'OUTDATED_PROVIDER_DATA' | 'STALE_INPUT';
    id: string;
    name: string;
    scheduledAt: string;
    selectedDrone: Readonly<{ displayName: string; id: string }>;
    status: string;
    updatedAt: string;
  }>[];
}>;

export type DashboardRequest = <T>(path: string, init?: RequestInit) => Promise<T>;
