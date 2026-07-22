import 'reflect-metadata';

import { Module, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { NestFactory } from '@nestjs/core';
import type { AddressInfo } from 'node:net';
import { DataSource, type EntityManager } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { AccessTokenAuthGuard } from '@api/common/auth/access-token-auth.guard';
import { RolesGuard } from '@api/common/auth/roles.guard';
import { CorrelationIdMiddleware } from '@api/common/http/correlation-id.middleware';
import { ObservabilityModule } from '@api/common/observability.module';
import {
  AnalysisProviderType,
  FlightAnalysisStatus,
  ProviderFreshnessStatus,
  RiskFindingSeverity,
} from '@api/modules/analyses/entities/analysis.enums';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';
import { InvalidAccessTokenException } from '@api/modules/auth/auth.exceptions';
import { RefreshSessionService } from '@api/modules/auth/services/refresh-session.service';
import { TokenService } from '@api/modules/auth/services/token.service';
import { AnalysisBatteryEstimate } from '@api/modules/battery-estimation/entities/analysis-battery-estimate.entity';
import { AnalysisSafetyEvaluation } from '@api/modules/safety-rules/entities/analysis-safety-evaluation.entity';
import { Battery } from '@api/modules/user-drones/entities/battery.entity';
import { UserDrone } from '@api/modules/user-drones/entities/user-drone.entity';
import { User } from '@api/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '@api/modules/users/entities/user.enums';
import { AnalysisEventBusService } from '@api/common/analysis-events/analysis-event-bus.service';
import { FlightPlanReportService } from '@api/modules/flight-plans/flight-plan-report.service';
import { FlightPlanStateTransitionService } from '@api/modules/flight-plans/flight-plan-state-transition.service';
import { FlightPlansController } from '@api/modules/flight-plans/flight-plans.controller';
import { FlightPlansService } from '@api/modules/flight-plans/flight-plans.service';
import { ReadyEligibilityService } from '@api/modules/flight-plans/ready-eligibility.service';
import { RouteCalculationService } from '@api/modules/flight-plans/route-calculation.service';
import { SecurityRateLimitGuard } from '@api/common/rate-limit/security-rate-limit.guard';
import { SecurityRateLimitStore } from '@api/common/rate-limit/security-rate-limit.store';
import { securityRateLimitConfig } from '@api/config/security-rate-limit.config';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { FlightPlanStatus } from '@api/modules/flight-plans/entities/flight-plan.enums';

type ErrorEnvelope = Readonly<{
  error: Readonly<{ code: string; correlationId: string; message: string }>;
  success: false;
}>;

type ReadyStore = {
  analyses: FlightAnalysis[];
  batteries: AnalysisBatteryEstimate[];
  evaluations: AnalysisSafetyEvaluation[];
  findings: RiskFinding[];
  plans: FlightPlan[];
  providers: AnalysisProviderSnapshot[];
};

function orderByCreation<T extends Readonly<{ createdAt: Date; id: string }>>(
  values: readonly T[],
): T[] {
  return [...values].toSorted(
    (left, right) =>
      right.createdAt.getTime() - left.createdAt.getTime() || Number(right.id) - Number(left.id),
  );
}

function createQueryBuilder<T extends Readonly<{ createdAt: Date; id: string }>>(
  values: readonly T[],
  matches: (value: T, parameters: Readonly<Record<string, unknown>>) => boolean,
) {
  let parameters: Readonly<Record<string, unknown>> = {};
  const builder = {
    addOrderBy: () => builder,
    andWhere: (_condition: string, next?: Readonly<Record<string, unknown>>) => {
      parameters = { ...parameters, ...next };
      return builder;
    },
    getOne: () =>
      Promise.resolve(
        orderByCreation(values.filter((value) => matches(value, parameters)))[0] ?? null,
      ),
    getOneOrFail: () => {
      const value = orderByCreation(
        values.filter((candidate) => matches(candidate, parameters)),
      )[0];
      if (value === undefined) throw new Error('Expected M10 E2E query result');
      return Promise.resolve(value);
    },
    leftJoinAndSelect: () => builder,
    orderBy: () => builder,
    setLock: () => builder,
    where: (_condition: string, next?: Readonly<Record<string, unknown>>) => {
      parameters = { ...parameters, ...next };
      return builder;
    },
  };

  return builder;
}

function createDataSource(store: ReadyStore): DataSource {
  const planRepository = {
    createQueryBuilder: () =>
      createQueryBuilder(
        store.plans,
        (plan, parameters) =>
          (parameters.id === undefined || plan.id === parameters.id) &&
          (parameters.ownerId === undefined || plan.ownerId === parameters.ownerId),
      ),
    save: (plan: FlightPlan) => {
      plan.updatedAt = new Date();
      return Promise.resolve(plan);
    },
  };
  const analysisRepository = {
    createQueryBuilder: () =>
      createQueryBuilder(
        store.analyses,
        (analysis, parameters) =>
          (parameters.flightPlanId === undefined ||
            analysis.flightPlanId === parameters.flightPlanId) &&
          (parameters.status === undefined || analysis.status === parameters.status) &&
          (parameters.routeVersion === undefined ||
            analysis.routeVersion === parameters.routeVersion),
      ),
    findOne: ({ where }: Readonly<{ where: Partial<FlightAnalysis> }>) =>
      Promise.resolve(
        store.analyses.find(
          (analysis) =>
            (where.id === undefined || analysis.id === where.id) &&
            (where.flightPlanId === undefined || analysis.flightPlanId === where.flightPlanId),
        ) ?? null,
      ),
  };
  const manager = {
    getRepository: (target: unknown): unknown => {
      if (target === FlightPlan) return planRepository;
      if (target === FlightAnalysis) return analysisRepository;
      if (target === AnalysisSafetyEvaluation) {
        return {
          findOne: ({ where }: Readonly<{ where: Partial<AnalysisSafetyEvaluation> }>) =>
            Promise.resolve(
              store.evaluations.find(
                (evaluation) => evaluation.flightAnalysisId === where.flightAnalysisId,
              ) ?? null,
            ),
        };
      }
      if (target === AnalysisProviderSnapshot) {
        return {
          find: ({ where }: Readonly<{ where: Partial<AnalysisProviderSnapshot> }>) =>
            Promise.resolve(
              store.providers.filter(
                (provider) => provider.flightAnalysisId === where.flightAnalysisId,
              ),
            ),
        };
      }
      if (target === AnalysisBatteryEstimate) {
        return {
          findOne: ({ where }: Readonly<{ where: Partial<AnalysisBatteryEstimate> }>) =>
            Promise.resolve(
              store.batteries.find(
                (battery) => battery.flightAnalysisId === where.flightAnalysisId,
              ) ?? null,
            ),
        };
      }
      if (target === RiskFinding) {
        return {
          find: ({ where }: Readonly<{ where: Partial<RiskFinding> }>) =>
            Promise.resolve(
              store.findings.filter(
                (finding) => finding.flightAnalysisId === where.flightAnalysisId,
              ),
            ),
        };
      }
      throw new Error('Unexpected M10 E2E repository target');
    },
    query: () => Promise.resolve([]),
  } as unknown as EntityManager;

  return {
    getRepository: manager.getRepository.bind(manager),
    manager,
    transaction: <T>(callback: (transactionManager: EntityManager) => Promise<T>) =>
      callback(manager),
  } as unknown as DataSource;
}

function createPlan(id: string, ownerId: string): FlightPlan {
  const now = new Date('2032-06-01T08:00:00.000Z');
  return Object.assign(new FlightPlan(), {
    archivedAt: null,
    battery: Object.assign(new Battery(), { id: `battery-${id}`, name: 'Test battery' }),
    batteryId: `battery-${id}`,
    createdAt: now,
    id,
    name: `M10 E2E ${id}`,
    ownerId,
    readyAnalysisId: null,
    readyAt: null,
    readyInputHash: null,
    readyRouteVersion: null,
    readyRuleSetVersion: null,
    readySafetyEvaluationId: null,
    readySafetyStatus: null,
    reservePercent: '20.00',
    routeVersion: 1,
    scheduledAt: new Date('2032-06-02T08:00:00.000Z'),
    status: FlightPlanStatus.ANALYZED,
    updatedAt: now,
    userDrone: Object.assign(new UserDrone(), { id: `drone-${id}`, displayName: 'Test drone' }),
    userDroneId: `drone-${id}`,
  });
}

function createAnalysis(plan: FlightPlan, id: string): FlightAnalysis {
  return Object.assign(new FlightAnalysis(), {
    completedAt: new Date('2032-06-01T08:05:00.000Z'),
    createdAt: new Date(`2032-06-01T08:0${id.slice(-1)}:00.000Z`),
    flightPlanId: plan.id,
    id,
    inputHash: `${id.padStart(64, 'a')}`.slice(0, 64),
    inputSnapshot: {
      battery: { id: plan.batteryId },
      drone: { id: plan.userDroneId },
      route: {
        flightPlanId: plan.id,
        reservePercent: 20,
        routeVersion: plan.routeVersion,
        scheduledAt: plan.scheduledAt.toISOString(),
      },
    },
    routeVersion: plan.routeVersion,
    ruleVersion: 'mvp-v2',
    safetyRuleSetHash: 'b'.repeat(64),
    status: FlightAnalysisStatus.COMPLETED,
  });
}

function addAnalysis(
  store: ReadyStore,
  plan: FlightPlan,
  id: string,
  safetyStatus: 'BLOCKED' | 'READY_CANDIDATE' | 'WARNING',
): FlightAnalysis {
  const analysis = createAnalysis(plan, id);
  store.analyses.push(analysis);
  store.evaluations.push(
    Object.assign(new AnalysisSafetyEvaluation(), {
      blockerCount: safetyStatus === 'BLOCKED' ? 1 : 0,
      confidenceScore: 100,
      flightAnalysisId: id,
      hasBlockers: safetyStatus === 'BLOCKED',
      id: `evaluation-${id}`,
      ruleSetHash: 'b'.repeat(64),
      ruleSetVersion: 'mvp-v2',
      safetyScore: 100,
      safetyStatus,
      status: 'COMPLETED',
      unresolvedCount: 0,
    }),
  );
  for (const providerType of [
    AnalysisProviderType.RESTRICTED_ZONES,
    AnalysisProviderType.WEATHER,
    AnalysisProviderType.TERRAIN,
  ]) {
    store.providers.push(
      Object.assign(new AnalysisProviderSnapshot(), {
        coverageMetadata: { status: 'SUCCEEDED' },
        expiresAt: new Date('2032-06-03T00:00:00.000Z'),
        flightAnalysisId: id,
        freshnessStatus: ProviderFreshnessStatus.FRESH,
        providerName: `${providerType} fixture`,
        providerType,
      }),
    );
  }
  store.batteries.push(
    Object.assign(new AnalysisBatteryEstimate(), {
      confidenceScore: 100,
      flightAnalysisId: id,
      upperReservePasses: true,
    }),
  );
  if (safetyStatus === 'BLOCKED') {
    store.findings.push(
      Object.assign(new RiskFinding(), {
        code: 'RESTRICTED_ZONE_INTERSECTION_PROHIBITED',
        flightAnalysisId: id,
        isBlocker: true,
        message: 'The route intersects a prohibited restricted zone.',
        recommendation: 'Move the affected route segment outside the restricted zone.',
        severity: RiskFindingSeverity.CRITICAL,
        sourceMetadata: { providerName: 'RESTRICTED_ZONES fixture' },
      }),
    );
  }

  return analysis;
}

describe('M10 READY and report HTTP invariants (E2E)', () => {
  let app: INestApplication;
  let baseUrl = '';
  let ownerToken = '';
  let otherToken = '';
  let store: ReadyStore;
  let blockedPlan: FlightPlan;
  let blockedAnalysis: FlightAnalysis;
  let cleanPlan: FlightPlan;
  let cleanAnalysis: FlightAnalysis;
  let outdatedPlan: FlightPlan;
  let outdatedAnalysis: FlightAnalysis;

  beforeAll(async () => {
    store = {
      analyses: [],
      batteries: [],
      evaluations: [],
      findings: [],
      plans: [],
      providers: [],
    };
    blockedPlan = createPlan('101', '1');
    cleanPlan = createPlan('102', '1');
    outdatedPlan = createPlan('103', '1');
    store.plans.push(blockedPlan, cleanPlan, outdatedPlan);
    blockedAnalysis = addAnalysis(store, blockedPlan, '201', 'BLOCKED');
    cleanAnalysis = addAnalysis(store, cleanPlan, '202', 'READY_CANDIDATE');
    outdatedAnalysis = addAnalysis(store, outdatedPlan, '203', 'READY_CANDIDATE');
    const users = new Map<string, User>([
      ['1', Object.assign(new User(), { id: '1', role: UserRole.USER, status: UserStatus.ACTIVE })],
      ['2', Object.assign(new User(), { id: '2', role: UserRole.USER, status: UserStatus.ACTIVE })],
    ]);
    const tokens = new TokenService({
      accessSecret: 'm10-ready-report-e2e-access-secret-at-least-32-characters',
      accessTtlSeconds: 900,
      refreshTtlSeconds: 2_592_000,
    });
    const sessions = {
      getAccessSession: vi.fn<RefreshSessionService['getAccessSession']>((claims) => {
        const user = users.get(claims.userId);
        if (user === undefined) throw new InvalidAccessTokenException();
        return Promise.resolve({ session: { id: claims.sessionId }, user } as Awaited<
          ReturnType<RefreshSessionService['getAccessSession']>
        >);
      }),
    };
    const dataSource = createDataSource(store);

    @Module({
      imports: [ObservabilityModule],
      controllers: [FlightPlansController],
      providers: [
        FlightPlansService,
        FlightPlanReportService,
        ReadyEligibilityService,
        FlightPlanStateTransitionService,
        AccessTokenAuthGuard,
        RolesGuard,
        { provide: DataSource, useValue: dataSource },
        { provide: TokenService, useValue: tokens },
        { provide: RefreshSessionService, useValue: sessions },
        { provide: RouteCalculationService, useValue: {} },
        { provide: SecurityRateLimitGuard, useValue: { canActivate: () => true } },
        { provide: SecurityRateLimitStore, useValue: { consume: vi.fn() } },
        { provide: securityRateLimitConfig.KEY, useValue: { keyPrefix: 'test', policies: {} } },
        { provide: AnalysisEventBusService, useValue: { publish: vi.fn() } },
        { provide: APP_GUARD, useExisting: AccessTokenAuthGuard },
        { provide: APP_GUARD, useExisting: RolesGuard },
      ],
    })
    class M10ReadyReportFixtureModule {}

    app = await NestFactory.create(M10ReadyReportFixtureModule, {
      abortOnError: false,
      logger: false,
    });
    const middleware = app.get(CorrelationIdMiddleware);
    app.use(middleware.use.bind(middleware));
    await app.listen(0, '127.0.0.1');
    const address = (app.getHttpServer() as { address(): AddressInfo | null }).address();
    if (address === null) throw new Error('Expected M10 E2E fixture server address');
    baseUrl = `http://127.0.0.1:${address.port}`;
    ownerToken = tokens.issueAccessToken(users.get('1') as User, 'owner-session').accessToken;
    otherToken = tokens.issueAccessToken(users.get('2') as User, 'other-session').accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  async function request(
    path: string,
    options: Readonly<{
      body?: unknown;
      correlationId?: string;
      method?: string;
      token?: string;
    }> = {},
  ): Promise<Response> {
    return fetch(`${baseUrl}${path}`, {
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      headers: {
        authorization: `Bearer ${options.token ?? ownerToken}`,
        ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(options.correlationId === undefined
          ? {}
          : { 'x-correlation-id': options.correlationId }),
      },
      method: options.method,
    });
  }

  it('rejects a high-score blocked plan through the real READY HTTP action without writing provenance', async () => {
    const response = await request(`/flight-plans/${blockedPlan.id}/ready`, {
      body: { analysisId: blockedAnalysis.id, expectedRouteVersion: blockedPlan.routeVersion },
      correlationId: 'm10-blocked-ready',
      method: 'POST',
    });
    const body = (await response.json()) as ErrorEnvelope;

    expect(response.status).toBe(409);
    expect(body.error).toMatchObject({
      code: 'ANALYSIS_HAS_BLOCKERS',
      correlationId: 'm10-blocked-ready',
    });
    expect(JSON.stringify(body)).not.toMatch(/stack|sql|password/i);
    expect(blockedPlan).toMatchObject({
      readyAnalysisId: null,
      readyAt: null,
      status: FlightPlanStatus.ANALYZED,
    });
    expect(
      store.evaluations.find((evaluation) => evaluation.flightAnalysisId === blockedAnalysis.id),
    ).toMatchObject({
      blockerCount: 1,
      safetyScore: 100,
      safetyStatus: 'BLOCKED',
    });

    const reportResponse = await request(`/flight-plans/${blockedPlan.id}/report`);
    const report = (await reportResponse.json()) as Readonly<{
      analysis: { safetyScore: number; safetyStatus: string };
      findings: readonly { isBlocker: boolean; reasonCode: string; source: string | null }[];
      readyEligibility: { eligible: boolean; reasons: readonly string[] };
    }>;
    expect(report.analysis).toMatchObject({ safetyScore: 100, safetyStatus: 'BLOCKED' });
    expect(report.findings[0]).toMatchObject({
      isBlocker: true,
      reasonCode: 'RESTRICTED_ZONE_INTERSECTION_PROHIBITED',
      source: 'RESTRICTED_ZONES fixture',
    });
    expect(report.readyEligibility).toMatchObject({ eligible: false });
    expect(report.readyEligibility.reasons).toContain('BLOCKING_FINDINGS_PRESENT');
  });

  it('keeps an outdated historical report readable while rejecting its direct READY request', async () => {
    outdatedPlan.routeVersion = 2;
    outdatedPlan.status = FlightPlanStatus.DRAFT;
    outdatedPlan.scheduledAt = new Date('2032-06-02T09:00:00.000Z');
    const reportResponse = await request(
      `/flight-plans/${outdatedPlan.id}/report?analysisId=${outdatedAnalysis.id}`,
    );
    const report = (await reportResponse.json()) as Readonly<{
      analysis: { id: string; isOutdated: boolean; safetyStatus: string };
      plan: { routeVersion: number };
      readyEligibility: { eligible: boolean };
    }>;
    const readyResponse = await request(`/flight-plans/${outdatedPlan.id}/ready`, {
      body: { analysisId: outdatedAnalysis.id, expectedRouteVersion: 1 },
      method: 'POST',
    });
    const error = (await readyResponse.json()) as ErrorEnvelope;

    expect(reportResponse.status).toBe(200);
    expect(report).toMatchObject({
      analysis: { id: outdatedAnalysis.id, isOutdated: true, safetyStatus: 'READY_CANDIDATE' },
      plan: { routeVersion: 2 },
      readyEligibility: { eligible: false },
    });
    expect(readyResponse.status).toBe(409);
    expect(error.error.code).toBe('ROUTE_VERSION_CONFLICT');
    expect(outdatedPlan).toMatchObject({ readyAnalysisId: null, status: FlightPlanStatus.DRAFT });
  });

  it('allows a clean latest analysis once, is idempotent on retry, and hides both report and action from another owner', async () => {
    const payload = { analysisId: cleanAnalysis.id, expectedRouteVersion: cleanPlan.routeVersion };
    const [first, duplicate] = await Promise.all([
      request(`/flight-plans/${cleanPlan.id}/ready`, { body: payload, method: 'POST' }),
      request(`/flight-plans/${cleanPlan.id}/ready`, { body: payload, method: 'POST' }),
    ]);
    const [crossReport, crossReady] = await Promise.all([
      request(`/flight-plans/${cleanPlan.id}/report`, { token: otherToken }),
      request(`/flight-plans/${cleanPlan.id}/ready`, {
        body: payload,
        method: 'POST',
        token: otherToken,
      }),
    ]);

    expect([first.status, duplicate.status]).toEqual([201, 201]);
    expect(cleanPlan.readyAt).toBeInstanceOf(Date);
    expect(cleanPlan).toMatchObject({
      readyAnalysisId: cleanAnalysis.id,
      readyRouteVersion: 1,
      readySafetyStatus: 'READY_CANDIDATE',
      status: FlightPlanStatus.READY,
    });
    expect(crossReport.status).toBe(404);
    expect(crossReady.status).toBe(404);
  });
});
