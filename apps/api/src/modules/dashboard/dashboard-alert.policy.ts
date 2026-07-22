import type { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import {
  FlightAnalysisStatus,
  ProviderFreshnessStatus,
} from '@api/modules/analyses/entities/analysis.enums';
import type { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import type { AnalysisSafetyEvaluation } from '@api/modules/safety-rules/entities/analysis-safety-evaluation.entity';
import { FlightPlanStatus } from '@api/modules/flight-plans/entities/flight-plan.enums';
import type { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';

import type { DashboardAlert, DashboardRecentPlan } from './dashboard.contract';

export const DASHBOARD_POLICY = Object.freeze({
  alertLimit: 16,
  lowBatteryHealthPercent: 70,
  recentDroneLimit: 4,
  recentPlanLimit: 8,
  upcomingWindowMs: 24 * 60 * 60 * 1_000,
  urgentWindowMs: 2 * 60 * 60 * 1_000,
  version: 'dashboard-alert-policy-v1',
});

type PlanContext = Readonly<{
  analysis: FlightAnalysis | null;
  blockerCount: number;
  currentRuleSetId: string | null;
  evaluation: AnalysisSafetyEvaluation | null;
  plan: FlightPlan;
  providers: readonly AnalysisProviderSnapshot[];
}>;

type WorkspaceContext = Readonly<{
  activeDroneCount: number;
  dronesMissingBatteryCount: number;
  lowHealthBatteryCount: number;
}>;

function planCta(planId: string, report = false): DashboardAlert['cta'] {
  return {
    href: report ? `/flight-plans/${planId}/report` : `/flight-plans/${planId}`,
    label: report ? 'View report' : 'Open flight plan',
  };
}

function alert(
  value: Omit<DashboardAlert, 'dismissible' | 'generatedAt'>,
  now: Date,
): DashboardAlert {
  return { ...value, dismissible: false, generatedAt: now };
}

export function hasOutdatedProviderData(
  providers: readonly AnalysisProviderSnapshot[],
  now: Date,
): boolean {
  return providers.some(
    (provider) =>
      provider.freshnessStatus !== ProviderFreshnessStatus.FRESH ||
      (provider.expiresAt !== null && provider.expiresAt.getTime() <= now.getTime()),
  );
}

export function getDashboardPlanAction(
  plan: FlightPlan,
  analysis: FlightAnalysis | null,
): DashboardRecentPlan['action'] {
  if (plan.status === FlightPlanStatus.DRAFT) {
    return { href: `/flight-plans/${plan.id}`, label: 'Continue planning' };
  }
  if (
    analysis?.status === FlightAnalysisStatus.QUEUED ||
    analysis?.status === FlightAnalysisStatus.RUNNING
  ) {
    return { href: `/flight-plans/${plan.id}`, label: 'View analysis progress' };
  }
  if (analysis?.status === FlightAnalysisStatus.FAILED) {
    return { href: `/flight-plans/${plan.id}`, label: 'Review analysis error' };
  }
  if (plan.status === FlightPlanStatus.ANALYZED) {
    return { href: `/flight-plans/${plan.id}/report`, label: 'Review findings' };
  }
  if (plan.status === FlightPlanStatus.READY || plan.status === FlightPlanStatus.COMPLETED) {
    return { href: `/flight-plans/${plan.id}/report`, label: 'View report' };
  }
  return { href: `/flight-plans/${plan.id}`, label: 'View flight plan' };
}

export function getDashboardPlanDataState(
  plan: FlightPlan,
  analysis: FlightAnalysis | null,
  providers: readonly AnalysisProviderSnapshot[],
  now: Date,
): DashboardRecentPlan['dataState'] {
  if (analysis === null) return 'NOT_ANALYZED';
  if (analysis.routeVersion !== plan.routeVersion) return 'STALE_INPUT';
  if (hasOutdatedProviderData(providers, now)) return 'OUTDATED_PROVIDER_DATA';
  return 'CURRENT';
}

export function buildDashboardAlerts(
  workspace: WorkspaceContext,
  plans: readonly PlanContext[],
  now: Date,
): readonly DashboardAlert[] {
  const alerts: DashboardAlert[] = [];

  if (workspace.activeDroneCount === 0) {
    alerts.push(
      alert(
        {
          basis: DASHBOARD_POLICY.version,
          code: 'NO_ACTIVE_DRONE',
          cta: { href: '/drones', label: 'Add your first drone' },
          description: 'Add a drone before creating a flight plan.',
          relatedEntity: { id: null, type: 'WORKSPACE' },
          severity: 'INFO',
          title: 'No active drone',
        },
        now,
      ),
    );
  }
  if (workspace.dronesMissingBatteryCount > 0) {
    alerts.push(
      alert(
        {
          basis: DASHBOARD_POLICY.version,
          code: 'DRONE_MISSING_BATTERY',
          cta: { href: '/drones', label: 'Add battery' },
          description: `${workspace.dronesMissingBatteryCount} active drone${workspace.dronesMissingBatteryCount === 1 ? '' : 's'} need an active battery before planning.`,
          relatedEntity: { id: null, type: 'DRONE' },
          severity: 'WARNING',
          title: 'Battery setup required',
        },
        now,
      ),
    );
  }
  if (workspace.lowHealthBatteryCount > 0) {
    alerts.push(
      alert(
        {
          basis: `${DASHBOARD_POLICY.version}; health below ${DASHBOARD_POLICY.lowBatteryHealthPercent}%`,
          code: 'LOW_BATTERY_HEALTH',
          cta: { href: '/drones', label: 'Review batteries' },
          description: `${workspace.lowHealthBatteryCount} active batter${workspace.lowHealthBatteryCount === 1 ? 'y has' : 'ies have'} health below the dashboard warning threshold.`,
          relatedEntity: { id: null, type: 'BATTERY' },
          severity: 'WARNING',
          title: 'Low battery health',
        },
        now,
      ),
    );
  }

  for (const context of plans) {
    const { analysis, blockerCount, currentRuleSetId, evaluation, plan, providers } = context;
    const entity = { id: plan.id, type: 'FLIGHT_PLAN' as const };
    if (plan.status === FlightPlanStatus.DRAFT) {
      alerts.push(
        alert(
          {
            basis: `plan status ${plan.status}`,
            code: 'DRAFT_PLAN_INCOMPLETE',
            cta: planCta(plan.id),
            description: `${plan.name} is still a draft and has not been fully assessed.`,
            relatedEntity: entity,
            severity: 'INFO',
            title: 'Continue your draft plan',
          },
          now,
        ),
      );
    }
    if (analysis?.status === FlightAnalysisStatus.FAILED) {
      alerts.push(
        alert(
          {
            basis: analysis.failureCode ?? 'analysis failed',
            code: 'ANALYSIS_FAILED',
            cta: planCta(plan.id),
            description: `${plan.name} could not be analyzed. Review the failure before retrying.`,
            relatedEntity: entity,
            severity: 'WARNING',
            title: 'Analysis needs attention',
          },
          now,
        ),
      );
    }
    if (analysis !== null && analysis.routeVersion !== plan.routeVersion) {
      alerts.push(
        alert(
          {
            basis: `analysis route v${analysis.routeVersion}; plan route v${plan.routeVersion}`,
            code: 'ANALYSIS_INPUT_STALE',
            cta: planCta(plan.id),
            description: `${plan.name} changed after its latest analysis. Run a new analysis before relying on current readiness.`,
            relatedEntity: entity,
            severity: 'WARNING',
            title: 'Plan changed after analysis',
          },
          now,
        ),
      );
    }
    if (analysis !== null && hasOutdatedProviderData(providers, now)) {
      alerts.push(
        alert(
          {
            basis: 'latest analysis contains stale, expired, or unknown provider data',
            code: 'PROVIDER_DATA_OUTDATED',
            cta: planCta(plan.id, analysis.status === FlightAnalysisStatus.COMPLETED),
            description: `${plan.name} uses provider data that is not current for a new assessment. Its historical report remains available.`,
            relatedEntity: entity,
            severity: 'WARNING',
            title: 'Provider data is outdated',
          },
          now,
        ),
      );
    }
    if (blockerCount > 0 || evaluation?.hasBlockers === true) {
      alerts.push(
        alert(
          {
            basis: `${Math.max(blockerCount, evaluation?.blockerCount ?? 0)} blocking findings`,
            code: 'BLOCKING_FINDINGS',
            cta: planCta(plan.id, true),
            description: `${plan.name} has blocking findings and cannot be marked ready.`,
            relatedEntity: entity,
            severity: 'BLOCKING',
            title: 'Blocking findings require review',
          },
          now,
        ),
      );
    }
    if (
      analysis?.safetyRuleSetId !== null &&
      analysis?.safetyRuleSetId !== undefined &&
      currentRuleSetId !== null &&
      analysis.safetyRuleSetId !== currentRuleSetId
    ) {
      alerts.push(
        alert(
          {
            basis: `historical rule version ${analysis.ruleVersion}`,
            code: 'HISTORICAL_POLICY_VERSION',
            cta: planCta(plan.id, analysis.status === FlightAnalysisStatus.COMPLETED),
            description: `${plan.name} retains a valid historical report. A new analysis may use a newer policy version.`,
            relatedEntity: entity,
            severity: 'INFO',
            title: 'Historical policy version',
          },
          now,
        ),
      );
    }
    const timeUntilScheduled = plan.scheduledAt.getTime() - now.getTime();
    if (
      timeUntilScheduled >= 0 &&
      timeUntilScheduled <= DASHBOARD_POLICY.upcomingWindowMs &&
      ![FlightPlanStatus.CANCELLED, FlightPlanStatus.COMPLETED, FlightPlanStatus.READY].includes(
        plan.status,
      )
    ) {
      alerts.push(
        alert(
          {
            basis: `${DASHBOARD_POLICY.version}; scheduled within ${DASHBOARD_POLICY.upcomingWindowMs / 3_600_000}h`,
            code: 'UPCOMING_PLAN_NOT_READY',
            cta: planCta(plan.id),
            description: `${plan.name} is scheduled soon but is not READY. This is an operational reminder, not a legal or safety threshold.`,
            relatedEntity: entity,
            severity:
              timeUntilScheduled <= DASHBOARD_POLICY.urgentWindowMs ? 'BLOCKING' : 'WARNING',
            title: 'Upcoming plan is not ready',
          },
          now,
        ),
      );
    }
  }

  const priority: Record<DashboardAlert['severity'], number> = {
    BLOCKING: 0,
    WARNING: 1,
    INFO: 2,
  };
  return alerts
    .sort((left, right) => priority[left.severity] - priority[right.severity])
    .slice(0, DASHBOARD_POLICY.alertLimit);
}
