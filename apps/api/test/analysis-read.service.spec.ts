import { describe, expect, it } from 'vitest';

import { AnalysisReadService } from '@api/modules/analyses/analysis-read.service';
import {
  AnalysisProgressStage,
  FlightAnalysisStatus,
} from '@api/modules/analyses/entities/analysis.enums';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { WeatherSampleStatus } from '@api/modules/analyses/entities/analysis-weather-snapshot.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { FlightPlanNotFoundException } from '@api/modules/flight-plans/flight-plan.exceptions';
import { UserRole } from '@api/modules/users/entities/user.enums';

const owner = { role: UserRole.USER, sessionId: 'session-1', userId: 'owner-1' };

function analysis(
  id: string,
  status: FlightAnalysisStatus,
  routeVersion: number,
  planRouteVersion = 2,
): FlightAnalysis {
  const createdAt = new Date(`2030-01-01T00:00:0${id}.000Z`);
  return {
    batteryEstimate: {
      expectedConsumptionFraction: '0.25',
      expectedFinalRemainingFraction: '0.75',
      formulaVersion: 'battery-formula-mvp-v1',
    },
    completedAt: status === FlightAnalysisStatus.COMPLETED ? createdAt : null,
    createdAt,
    executionCapabilities: null,
    failedStage: status === FlightAnalysisStatus.FAILED ? 'WEATHER_EVALUATION' : null,
    failureCode: status === FlightAnalysisStatus.FAILED ? 'PROVIDER_UNAVAILABLE' : null,
    failureMessage: status === FlightAnalysisStatus.FAILED ? 'Safe failure summary' : null,
    failureRetryable: status === FlightAnalysisStatus.FAILED,
    flightPlan: {
      id: 'plan-1',
      ownerId: owner.userId,
      routeVersion: planRouteVersion,
    } as FlightPlan,
    flightPlanId: 'plan-1',
    id,
    inputHash: 'a'.repeat(64),
    inputSnapshot: {
      calculation: { kpis: { totalDistanceMeters: 1_200, totalMissionSeconds: 300 } },
    },
    lifecycleVersion: 2,
    progressPercent: status === FlightAnalysisStatus.RUNNING ? 50 : 100,
    progressStage:
      status === FlightAnalysisStatus.COMPLETED
        ? AnalysisProgressStage.COMPLETED
        : status === FlightAnalysisStatus.FAILED
          ? AnalysisProgressStage.FAILED
          : AnalysisProgressStage.WEATHER_EVALUATION,
    retryOfAnalysisId: null,
    routeVersion,
    ruleVersion: 'safety-rule-mvp-v1',
    status,
    updatedAt: createdAt,
  } as FlightAnalysis;
}

function chain<T>(one: T | null, many: readonly FlightAnalysis[] = []) {
  const builder = {
    addOrderBy: () => builder,
    andWhere: () => builder,
    getMany: () => Promise.resolve([...many]),
    getOne: () => Promise.resolve(one),
    innerJoinAndSelect: () => builder,
    leftJoinAndSelect: () => builder,
    orderBy: () => builder,
    where: () => builder,
  };
  return builder;
}

function dataSource(
  plan: FlightPlan | null,
  analyses: readonly FlightAnalysis[],
  ownedAnalysis: FlightAnalysis | null = analyses[0] ?? null,
) {
  return {
    getRepository(entity: unknown) {
      if (entity === FlightPlan) return { createQueryBuilder: () => chain(plan) };
      if (entity === FlightAnalysis) {
        return { createQueryBuilder: () => chain(ownedAnalysis, analyses) };
      }
      throw new Error('Unexpected repository');
    },
  };
}

describe('AnalysisReadService', () => {
  it('returns an empty latest-analysis result for an owned plan without analyses', async () => {
    const service = new AnalysisReadService(
      dataSource({ id: 'plan-1', ownerId: owner.userId } as FlightPlan, []) as never,
    );

    await expect(service.getLatestOwned(owner, 'plan-1')).resolves.toEqual({
      currentCompleted: null,
      latestAttempt: null,
      latestCompleted: null,
    });
  });

  it('classifies the latest attempt, latest completed, and current completed analysis accurately', async () => {
    const failedRetry = analysis('3', FlightAnalysisStatus.FAILED, 2);
    const currentCompleted = analysis('2', FlightAnalysisStatus.COMPLETED, 2);
    const outdatedCompleted = analysis('1', FlightAnalysisStatus.COMPLETED, 1);
    const service = new AnalysisReadService(
      dataSource({ id: 'plan-1', ownerId: owner.userId } as FlightPlan, [
        failedRetry,
        currentCompleted,
        outdatedCompleted,
      ]) as never,
    );

    const result = await service.getLatestOwned(owner, 'plan-1');

    expect(result.latestAttempt).toMatchObject({
      analysisId: '3',
      isLatestAttempt: true,
      isLatestCompleted: false,
      status: FlightAnalysisStatus.FAILED,
    });
    expect(result.latestCompleted).toMatchObject({
      analysisId: '2',
      isCurrent: true,
      isLatestAttempt: false,
      isLatestCompleted: true,
    });
    expect(result.currentCompleted?.analysisId).toBe('2');
  });

  it('does not reveal a missing or foreign plan through the latest endpoint', async () => {
    const service = new AnalysisReadService(dataSource(null, []) as never);

    await expect(service.getLatestOwned(owner, 'plan-1')).rejects.toBeInstanceOf(
      FlightPlanNotFoundException,
    );
  });

  it('returns owned Flight Log options with route and comparable-metric eligibility', async () => {
    const current = analysis('3', FlightAnalysisStatus.COMPLETED, 2);
    const outdated = analysis('2', FlightAnalysisStatus.COMPLETED, 1);
    const running = analysis('1', FlightAnalysisStatus.RUNNING, 2);
    const plan = {
      id: 'plan-1',
      name: 'Harbor survey',
      ownerId: owner.userId,
      readyAnalysisId: '3',
      routeVersion: 2,
    } as FlightPlan;
    const service = new AnalysisReadService(
      dataSource(plan, [current, outdated, running]) as never,
    );

    await expect(service.getFlightLogOptionsOwned(owner, plan.id)).resolves.toEqual({
      flightPlan: { id: plan.id, name: plan.name, routeVersion: 2 },
      items: [
        expect.objectContaining({
          analysisId: '3',
          predictedMetricsAvailable: true,
          reasonCodes: [],
          recommended: true,
          selectable: true,
        }),
        expect.objectContaining({
          analysisId: '2',
          reasonCodes: ['ANALYSIS_ROUTE_VERSION_MISMATCH'],
          selectable: false,
        }),
        expect.objectContaining({
          analysisId: '1',
          reasonCodes: ['ANALYSIS_NOT_COMPLETED'],
          selectable: false,
        }),
      ],
    });
  });

  it('returns accurate latest flags when an older analysis is read directly', async () => {
    const latest = analysis('2', FlightAnalysisStatus.COMPLETED, 2);
    const older = analysis('1', FlightAnalysisStatus.COMPLETED, 1);
    const service = new AnalysisReadService(
      dataSource(
        { id: 'plan-1', ownerId: owner.userId } as FlightPlan,
        [latest, older],
        older,
      ) as never,
    );

    await expect(service.getOwned(owner, '1')).resolves.toMatchObject({
      analysisId: '1',
      isCurrent: false,
      isLatestAttempt: false,
      isLatestCompleted: false,
      outdated: true,
    });
  });

  it('derives the precise safe reason for legacy weather coverage failures', async () => {
    const legacy = analysis('4', FlightAnalysisStatus.FAILED, 2);
    legacy.failureCode = 'WEATHER_MINIMUM_COVERAGE_NOT_MET';
    legacy.failureRetryable = false;
    legacy.weatherSnapshots = [
      {
        failureCode: 'WEATHER_FORECAST_TIME_UNSUPPORTED',
        status: WeatherSampleStatus.UNSUPPORTED,
      },
      {
        failureCode: 'WEATHER_FORECAST_TIME_UNSUPPORTED',
        status: WeatherSampleStatus.UNSUPPORTED,
      },
    ] as never;
    const service = new AnalysisReadService(
      dataSource({ id: 'plan-1', ownerId: owner.userId } as FlightPlan, [legacy]) as never,
    );

    await expect(service.getOwned(owner, legacy.id)).resolves.toMatchObject({
      failure: {
        code: 'WEATHER_FORECAST_WINDOW_UNAVAILABLE',
        retryable: false,
        stage: 'WEATHER_EVALUATION',
      },
    });
  });
});
