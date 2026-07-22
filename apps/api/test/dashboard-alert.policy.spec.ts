import { describe, expect, it } from 'vitest';

import {
  FlightAnalysisStatus,
  ProviderFreshnessStatus,
} from '@api/modules/analyses/entities/analysis.enums';
import type { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import type { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { FlightPlanStatus } from '@api/modules/flight-plans/entities/flight-plan.enums';
import type { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import type { AnalysisSafetyEvaluation } from '@api/modules/safety-rules/entities/analysis-safety-evaluation.entity';
import {
  buildDashboardAlerts,
  DASHBOARD_POLICY,
  getDashboardPlanAction,
  getDashboardPlanDataState,
} from '@api/modules/dashboard/dashboard-alert.policy';

const now = new Date('2026-07-22T04:00:00.000Z');

function plan(overrides: Partial<FlightPlan> = {}): FlightPlan {
  return {
    id: '10',
    name: 'Harbor inspection',
    status: FlightPlanStatus.ANALYZED,
    routeVersion: 3,
    scheduledAt: new Date(now.getTime() + 60 * 60 * 1_000),
    ...overrides,
  } as FlightPlan;
}

function analysis(overrides: Partial<FlightAnalysis> = {}): FlightAnalysis {
  return {
    id: '20',
    flightPlanId: '10',
    failureCode: null,
    progressPercent: 100,
    routeVersion: 3,
    ruleVersion: 'rules-v1',
    safetyRuleSetId: '100',
    status: FlightAnalysisStatus.COMPLETED,
    ...overrides,
  } as FlightAnalysis;
}

function provider(overrides: Partial<AnalysisProviderSnapshot> = {}): AnalysisProviderSnapshot {
  return {
    expiresAt: new Date(now.getTime() + 60_000),
    freshnessStatus: ProviderFreshnessStatus.FRESH,
    ...overrides,
  } as AnalysisProviderSnapshot;
}

function evaluation(overrides: Partial<AnalysisSafetyEvaluation> = {}): AnalysisSafetyEvaluation {
  return { blockerCount: 0, hasBlockers: false, ...overrides } as AnalysisSafetyEvaluation;
}

describe('dashboard alert policy', () => {
  it('uses bounded, documented dashboard thresholds', () => {
    expect(DASHBOARD_POLICY.recentPlanLimit).toBe(8);
    expect(DASHBOARD_POLICY.alertLimit).toBe(16);
    expect(DASHBOARD_POLICY.lowBatteryHealthPercent).toBe(70);
    expect(DASHBOARD_POLICY.version).toMatch(/^dashboard-alert-policy-v\d+$/);
  });

  it('creates prerequisite alerts without inventing a flight-plan transition', () => {
    const alerts = buildDashboardAlerts(
      { activeDroneCount: 0, dronesMissingBatteryCount: 1, lowHealthBatteryCount: 1 },
      [],
      now,
    );

    expect(alerts.map((item) => item.code)).toEqual([
      'DRONE_MISSING_BATTERY',
      'LOW_BATTERY_HEALTH',
      'NO_ACTIVE_DRONE',
    ]);
    expect(alerts.find((item) => item.code === 'NO_ACTIVE_DRONE')?.cta.href).toBe('/drones');
  });

  it('distinguishes stale input, provider freshness, blockers, failure, and upcoming readiness', () => {
    const targetPlan = plan({ status: FlightPlanStatus.ANALYSIS_FAILED });
    const targetAnalysis = analysis({
      failureCode: 'ANALYSIS_PROCESSING_FAILED',
      routeVersion: 2,
      status: FlightAnalysisStatus.FAILED,
    });
    const alerts = buildDashboardAlerts(
      { activeDroneCount: 1, dronesMissingBatteryCount: 0, lowHealthBatteryCount: 0 },
      [
        {
          analysis: targetAnalysis,
          blockerCount: 2,
          currentRuleSetId: '101',
          evaluation: evaluation({ blockerCount: 2, hasBlockers: true }),
          plan: targetPlan,
          providers: [provider({ freshnessStatus: ProviderFreshnessStatus.STALE })],
        },
      ],
      now,
    );

    expect(alerts.map((item) => item.code)).toEqual([
      'BLOCKING_FINDINGS',
      'UPCOMING_PLAN_NOT_READY',
      'ANALYSIS_FAILED',
      'ANALYSIS_INPUT_STALE',
      'PROVIDER_DATA_OUTDATED',
      'HISTORICAL_POLICY_VERSION',
    ]);
    expect(alerts.find((item) => item.code === 'BLOCKING_FINDINGS')?.severity).toBe('BLOCKING');
    expect(alerts.find((item) => item.code === 'HISTORICAL_POLICY_VERSION')?.severity).toBe('INFO');
  });

  it('maps plan actions and data state from existing domain states', () => {
    expect(getDashboardPlanAction(plan({ status: FlightPlanStatus.DRAFT }), null).label).toBe(
      'Continue planning',
    );
    expect(
      getDashboardPlanAction(plan(), analysis({ status: FlightAnalysisStatus.RUNNING })).label,
    ).toBe('View analysis progress');
    expect(getDashboardPlanDataState(plan(), analysis({ routeVersion: 2 }), [], now)).toBe(
      'STALE_INPUT',
    );
    expect(
      getDashboardPlanDataState(
        plan(),
        analysis(),
        [provider({ freshnessStatus: ProviderFreshnessStatus.EXPIRED })],
        now,
      ),
    ).toBe('OUTDATED_PROVIDER_DATA');
  });
});
