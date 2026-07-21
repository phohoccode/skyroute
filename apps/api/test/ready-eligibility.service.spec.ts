import { describe, expect, it } from 'vitest';
import type { EntityManager } from 'typeorm';

import {
  AnalysisProviderType,
  FlightAnalysisStatus,
  ProviderFreshnessStatus,
} from '@api/modules/analyses/entities/analysis.enums';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { AnalysisBatteryEstimate } from '@api/modules/battery-estimation/entities/analysis-battery-estimate.entity';
import { AnalysisSafetyEvaluation } from '@api/modules/safety-rules/entities/analysis-safety-evaluation.entity';
import type { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { ReadyEligibilityService } from '@api/modules/flight-plans/ready-eligibility.service';

const scheduledAt = new Date('2031-01-01T08:00:00.000Z');

function createManager(
  overrides: Readonly<{
    evaluation?: Partial<AnalysisSafetyEvaluation>;
    providers?: readonly Partial<AnalysisProviderSnapshot>[];
  }> = {},
): EntityManager {
  const analysis = {
    flightPlanId: '12',
    id: '34',
    inputHash: 'a'.repeat(64),
    inputSnapshot: {
      battery: { id: '9' },
      drone: { id: '8' },
      route: {
        flightPlanId: '12',
        reservePercent: 20,
        routeVersion: 4,
        scheduledAt: scheduledAt.toISOString(),
      },
    },
    routeVersion: 4,
    ruleVersion: 'mvp-v2',
    safetyRuleSetHash: 'b'.repeat(64),
    status: FlightAnalysisStatus.COMPLETED,
  } as FlightAnalysis;
  const evaluation = {
    blockerCount: 0,
    confidenceScore: 100,
    hasBlockers: false,
    id: '55',
    ruleSetHash: 'b'.repeat(64),
    ruleSetVersion: 'mvp-v2',
    safetyStatus: 'READY_CANDIDATE',
    status: 'COMPLETED',
    unresolvedCount: 0,
    ...overrides.evaluation,
  } as AnalysisSafetyEvaluation;
  const providers = (overrides.providers ??
    [
      AnalysisProviderType.RESTRICTED_ZONES,
      AnalysisProviderType.WEATHER,
      AnalysisProviderType.TERRAIN,
    ].map((providerType) => ({
      coverageMetadata: { status: 'SUCCEEDED' },
      expiresAt: new Date('2032-01-01T00:00:00.000Z'),
      freshnessStatus: ProviderFreshnessStatus.FRESH,
      providerType,
    }))) as AnalysisProviderSnapshot[];
  const battery = {
    confidenceScore: 100,
    upperReservePasses: true,
  } as AnalysisBatteryEstimate;
  const repository = (entity: unknown): unknown => {
    if (entity === FlightAnalysis) {
      return {
        createQueryBuilder: () => ({
          addOrderBy: () => ({ getOne: () => Promise.resolve(analysis) }),
          andWhere: () => ({
            andWhere: () => ({
              addOrderBy: () => ({ getOne: () => Promise.resolve(analysis) }),
              orderBy: () => ({ addOrderBy: () => ({ getOne: () => Promise.resolve(analysis) }) }),
            }),
            orderBy: () => ({ addOrderBy: () => ({ getOne: () => Promise.resolve(analysis) }) }),
          }),
          orderBy: () => ({ addOrderBy: () => ({ getOne: () => Promise.resolve(analysis) }) }),
          where: () => ({
            andWhere: () => ({
              andWhere: () => ({
                orderBy: () => ({
                  addOrderBy: () => ({ getOne: () => Promise.resolve(analysis) }),
                }),
              }),
            }),
          }),
        }),
        findOne: () => Promise.resolve(analysis),
      };
    }
    if (entity === AnalysisSafetyEvaluation) return { findOne: () => Promise.resolve(evaluation) };
    if (entity === AnalysisProviderSnapshot) return { find: () => Promise.resolve(providers) };
    if (entity === AnalysisBatteryEstimate) return { findOne: () => Promise.resolve(battery) };
    throw new Error('Unexpected repository');
  };

  return { getRepository: repository } as unknown as EntityManager;
}

const flightPlan = {
  batteryId: '9',
  id: '12',
  reservePercent: '20.00',
  routeVersion: 4,
  scheduledAt,
  userDroneId: '8',
} as FlightPlan;

describe('ReadyEligibilityService', () => {
  it('accepts only a current, complete and fully supported ready candidate', async () => {
    const result = await new ReadyEligibilityService().evaluate(createManager(), flightPlan, '34');

    expect(result).toMatchObject({ eligible: true, reasons: [] });
  });

  it('rejects blockers and stale provider evidence without relying on a score', async () => {
    const result = await new ReadyEligibilityService().evaluate(
      createManager({
        evaluation: { blockerCount: 1, hasBlockers: true, safetyScore: 100 },
        providers: [
          {
            expiresAt: null,
            freshnessStatus: ProviderFreshnessStatus.STALE,
            providerType: AnalysisProviderType.WEATHER,
          },
        ],
      }),
      flightPlan,
      '34',
    );

    expect(result.eligible).toBe(false);
    expect(result.reasons).toContain('BLOCKING_FINDINGS_PRESENT');
    expect(result.reasons).toContain('PROVIDER_DATA_STALE');
    expect(result.reasons).toContain('PROVIDER_DATA_MISSING');
  });
});
