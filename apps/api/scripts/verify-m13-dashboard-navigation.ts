import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';

import { NestFactory } from '@nestjs/core';
import { config as loadEnvironmentFile } from 'dotenv';
import Redis from 'ioredis';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { FlightAnalysisStatus } from '../src/modules/analyses/entities/analysis.enums';
import { AnalysisProgressStage } from '../src/modules/analyses/entities/analysis.enums';
import { FlightPlanStatus } from '../src/modules/flight-plans/entities/flight-plan.enums';
import { FlightPlan } from '../src/modules/flight-plans/entities/flight-plan.entity';
import {
  BatteryStatus,
  UserDroneStatus,
} from '../src/modules/user-drones/entities/user-drone.enums';
import { Battery } from '../src/modules/user-drones/entities/battery.entity';
import { UserDrone } from '../src/modules/user-drones/entities/user-drone.entity';
import { UserRole, UserStatus } from '../src/modules/users/entities/user.enums';
import { User } from '../src/modules/users/entities/user.entity';

type AuthenticationResponse = Readonly<{
  accessToken: string;
  user: Readonly<{ id: string; role: UserRole }>;
}>;

type DashboardResponse = Readonly<{
  alerts: readonly Readonly<{ code: string; severity: string }>[];
  currentUser: Readonly<{ id: string; role: UserRole }>;
  droneSummary: Readonly<{
    activeBatteryCount: number;
    activeDroneCount: number;
    dronesMissingBatteryCount: number;
  }>;
  quickActions: readonly Readonly<{ code: string; enabled: boolean }>[];
  recentPlans: readonly Readonly<{
    dataState: string;
    id: string;
    name: string;
  }>[];
}>;

type ErrorResponse = Readonly<{
  error: Readonly<{ code: string }>;
  success: false;
}>;

type HttpResponse<T> = Readonly<{ body: T; status: number }>;

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

function addressPort(value: string | AddressInfo | null): number {
  if (value === null || typeof value === 'string') throw new Error('Expected a TCP address');
  return value.port;
}

async function asJson<T>(response: Response): Promise<HttpResponse<T>> {
  return { body: (await response.json()) as T, status: response.status };
}

async function run(): Promise<void> {
  const database = `skyroute_m13_${process.pid}_${Date.now()}`;
  assert.match(database, /^skyroute_m13_\d+_\d+$/);
  const originalDatabase = process.env.DB_DATABASE;
  const originalAccessSecret = process.env.JWT_ACCESS_SECRET;
  const originalQueuePrefix = process.env.ANALYSIS_QUEUE_PREFIX;
  const originalRateLimitPrefix = process.env.AUTH_RATE_LIMIT_KEY_PREFIX;
  const rateLimitPrefix = `skyroute:m13:${process.pid}:${Date.now()}`;
  process.env.JWT_ACCESS_SECRET = 'm13-verifier-access-secret-at-least-32-characters';
  process.env.ANALYSIS_QUEUE_PREFIX = `m13-${process.pid}-${Date.now()}`;
  process.env.AUTH_RATE_LIMIT_KEY_PREFIX = rateLimitPrefix;
  const options = createDatabaseOptions(process.env);
  const administrator = await createConnection({
    host: options.host,
    password: options.password,
    port: options.port,
    user: options.username,
  });
  let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
  let migration: DataSource | undefined;
  let created = false;

  try {
    await administrator.query(
      `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    created = true;
    migration = new DataSource(
      createDatabaseOptions({ ...process.env, DB_DATABASE: database, DB_LOGGING: 'false' }),
    );
    await migration.initialize();
    await migration.runMigrations();
    assert.equal(await migration.showMigrations(), false);
    await migration.destroy();
    migration = undefined;

    process.env.DB_DATABASE = database;
    const { AppModule } = await import('../src/app.module');
    const { StructuredLoggerService } =
      await import('../src/common/logging/structured-logger.service');
    app = await NestFactory.create(AppModule, { bufferLogs: true });
    app.useLogger(app.get(StructuredLoggerService));
    app.flushLogs();
    await app.listen(0, '127.0.0.1');
    const server = app.getHttpServer() as unknown as { address(): string | AddressInfo | null };
    const endpoint = `http://127.0.0.1:${addressPort(server.address())}`;
    const dataSource = app.get(DataSource);
    const password = 'M13 verifier password 123!';

    const request = async <T>(
      method: 'GET' | 'POST',
      path: string,
      body?: Readonly<Record<string, unknown>>,
      token?: string,
    ): Promise<HttpResponse<T>> =>
      asJson<T>(
        await fetch(`${endpoint}${path}`, {
          method,
          headers: {
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
            ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
            'x-correlation-id': `m13-${method}-${path}`,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    const register = async (email: string, displayName: string): Promise<string> => {
      const response = await request<Readonly<{ id: string }>>('POST', '/auth/register', {
        displayName,
        email,
        password,
      });
      assert.equal(response.status, 201);
      return response.body.id;
    };
    const login = async (email: string): Promise<AuthenticationResponse> => {
      const response = await request<AuthenticationResponse>('POST', '/auth/login', {
        email,
        password,
      });
      assert.equal(response.status, 200);
      return response.body;
    };

    const userAId = await register('m13-a@example.test', 'M13 User A');
    const userBId = await register('m13-b@example.test', 'M13 User B');
    const adminId = await register('m13-admin@example.test', 'M13 Admin');
    const userRepository = dataSource.getRepository(User);
    const passwordSource = await userRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :userAId', { userAId })
      .getOneOrFail();
    const lockedUser = await userRepository.save(
      userRepository.create({
        archivedAt: null,
        deletedAt: null,
        displayName: 'M13 Locked',
        email: 'm13-locked@example.test',
        lastLoginAt: null,
        passwordHash: passwordSource.passwordHash,
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
      }),
    );
    const archivedUser = await userRepository.save(
      userRepository.create({
        archivedAt: null,
        deletedAt: null,
        displayName: 'M13 Archived',
        email: 'm13-archived@example.test',
        lastLoginAt: null,
        passwordHash: passwordSource.passwordHash,
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
      }),
    );
    const lockedId = lockedUser.id;
    const archivedId = archivedUser.id;
    await dataSource.query('UPDATE users SET role = ? WHERE id = ?', [UserRole.ADMIN, adminId]);

    const [userA, userB, admin, locked, archived] = await Promise.all([
      login('m13-a@example.test'),
      login('m13-b@example.test'),
      login('m13-admin@example.test'),
      login('m13-locked@example.test'),
      login('m13-archived@example.test'),
    ]);
    assert.equal(admin.user.role, UserRole.ADMIN);

    const createAircraft = async (ownerId: string, name: string) => {
      const droneRepository = dataSource.getRepository(UserDrone);
      const drone = await droneRepository.save(
        droneRepository.create({
          archivedAt: null,
          customSpecs: {
            cruiseSpeedMps: 12,
            maxSpeedMps: 18,
            maxWindSpeedMps: 10,
            nominalFlightMinutes: 30,
            weightKg: 1.2,
          },
          displayName: name,
          droneModel: null,
          droneModelId: null,
          isCustomConfiguration: true,
          ownerId,
          status: UserDroneStatus.ACTIVE,
        }),
      );
      const batteryRepository = dataSource.getRepository(Battery);
      const battery = await batteryRepository.save(
        batteryRepository.create({
          archivedAt: null,
          capacity: '5000.000',
          cycleCount: 20,
          healthPercent: '95.00',
          name: `${name} battery`,
          status: BatteryStatus.ACTIVE,
          userDroneId: drone.id,
        }),
      );
      return { battery, drone };
    };
    const aircraftA = await createAircraft(userAId, 'A survey drone');
    const aircraftB = await createAircraft(userBId, 'B private drone');
    const planRepository = dataSource.getRepository(FlightPlan);
    const planIds: string[] = [];
    for (let index = 0; index < 10; index += 1) {
      const plan = await planRepository.save(
        planRepository.create({
          archivedAt: null,
          batteryId: aircraftA.battery.id,
          name: `A plan ${index}`,
          ownerId: userAId,
          reservePercent: '20.00',
          routeGeometry: null,
          routeVersion: index === 9 ? 2 : 0,
          scheduledAt: new Date(Date.now() + (index + 1) * 60 * 60 * 1_000),
          status: index === 9 ? FlightPlanStatus.ANALYSIS_FAILED : FlightPlanStatus.DRAFT,
          userDroneId: aircraftA.drone.id,
        }),
      );
      planIds.push(plan.id);
      await dataSource.query('UPDATE flight_plans SET updated_at = ? WHERE id = ?', [
        new Date(Date.now() + index * 1_000),
        plan.id,
      ]);
    }
    await planRepository.save(
      planRepository.create({
        archivedAt: null,
        batteryId: aircraftB.battery.id,
        name: 'B private plan',
        ownerId: userBId,
        reservePercent: '20.00',
        routeGeometry: null,
        routeVersion: 0,
        scheduledAt: new Date(Date.now() + 86_400_000),
        status: FlightPlanStatus.DRAFT,
        userDroneId: aircraftB.drone.id,
      }),
    );
    await planRepository.save(
      planRepository.create({
        archivedAt: new Date(),
        batteryId: aircraftA.battery.id,
        name: 'A archived plan',
        ownerId: userAId,
        reservePercent: '20.00',
        routeGeometry: null,
        routeVersion: 0,
        scheduledAt: new Date(Date.now() + 86_400_000),
        status: FlightPlanStatus.DRAFT,
        userDroneId: aircraftA.drone.id,
      }),
    );

    const stalePlanId = planIds.at(-1);
    assert.ok(stalePlanId);
    await dataSource.query(
      `INSERT INTO flight_analyses
        (flight_plan_id, status, route_version, input_hash, idempotency_key,
         job_contract_version, rule_version, route_calculation_version, input_snapshot,
         progress_percent, progress_stage, queued_at, failed_at, failure_code, failure_message)
       VALUES (?, ?, 1, ?, ?, 'm13-v1', 'historical-rules-v1', 'route-v1', ?,
         100, ?, NOW(3), NOW(3), 'ANALYSIS_PROCESSING_FAILED', 'Safe verifier failure')`,
      [
        stalePlanId,
        FlightAnalysisStatus.FAILED,
        'a'.repeat(64),
        'b'.repeat(64),
        JSON.stringify({ verifier: true }),
        AnalysisProgressStage.FAILED,
      ],
    );
    const analysisRows = await dataSource.query<readonly Readonly<{ id: string }>[]>(
      'SELECT id FROM flight_analyses WHERE idempotency_key = ?',
      ['b'.repeat(64)],
    );
    const analysisId = analysisRows[0]?.id;
    assert.ok(analysisId);
    await dataSource.query(
      `INSERT INTO risk_findings
        (flight_analysis_id, code, severity, is_blocker, message, recommendation)
       VALUES (?, 'VERIFIER_BLOCKER', 'CRITICAL', 1, 'Verifier blocking finding', 'Review plan')`,
      [analysisId],
    );
    await dataSource.query(
      `INSERT INTO analysis_provider_snapshots
        (flight_analysis_id, provider_type, provider_name, source_key, freshness_status, expires_at)
       VALUES (?, 'WEATHER', 'verifier-weather', ?, 'STALE', DATE_SUB(NOW(3), INTERVAL 1 HOUR))`,
      [analysisId, 'c'.repeat(64)],
    );

    const anonymous = await request<ErrorResponse>('GET', '/dashboard');
    assert.equal(anonymous.status, 401);
    assert.equal(anonymous.body.error.code, 'INVALID_ACCESS_TOKEN');

    const dashboardA = await request<DashboardResponse>(
      'GET',
      '/dashboard',
      undefined,
      userA.accessToken,
    );
    assert.equal(dashboardA.status, 200);
    assert.equal(dashboardA.body.currentUser.id, userAId);
    assert.equal(dashboardA.body.recentPlans.length, 8);
    assert.equal(dashboardA.body.recentPlans[0]?.id, stalePlanId);
    assert.equal(
      dashboardA.body.recentPlans.some((plan) => plan.name.includes('B private')),
      false,
    );
    assert.equal(
      dashboardA.body.recentPlans.some((plan) => plan.name.includes('archived')),
      false,
    );
    assert.equal(dashboardA.body.droneSummary.activeDroneCount, 1);
    assert.equal(dashboardA.body.droneSummary.activeBatteryCount, 1);
    assert.equal(
      dashboardA.body.quickActions.find((action) => action.code === 'CREATE_FLIGHT_PLAN')?.enabled,
      true,
    );
    for (const code of [
      'ANALYSIS_FAILED',
      'ANALYSIS_INPUT_STALE',
      'BLOCKING_FINDINGS',
      'PROVIDER_DATA_OUTDATED',
      'UPCOMING_PLAN_NOT_READY',
    ]) {
      assert.equal(
        dashboardA.body.alerts.some((item) => item.code === code),
        true,
        code,
      );
    }
    const serialized = JSON.stringify(dashboardA.body);
    for (const forbidden of [
      'password',
      'accessToken',
      'refreshToken',
      'inputSnapshot',
      'ownerId',
    ]) {
      assert.equal(serialized.includes(forbidden), false, forbidden);
    }

    const dashboardB = await request<DashboardResponse>(
      'GET',
      '/dashboard',
      undefined,
      userB.accessToken,
    );
    assert.equal(dashboardB.body.recentPlans.length, 1);
    assert.equal(dashboardB.body.recentPlans[0]?.name, 'B private plan');

    const adminDashboard = await request<DashboardResponse>(
      'GET',
      '/dashboard',
      undefined,
      admin.accessToken,
    );
    assert.equal(adminDashboard.status, 200);
    assert.equal(adminDashboard.body.currentUser.id, adminId);
    assert.equal(adminDashboard.body.recentPlans.length, 0);

    await dataSource.query('UPDATE users SET status = ? WHERE id = ?', [
      UserStatus.LOCKED,
      lockedId,
    ]);
    await dataSource.query('UPDATE users SET status = ?, archived_at = NOW(3) WHERE id = ?', [
      UserStatus.ARCHIVED,
      archivedId,
    ]);
    const lockedDashboard = await request<ErrorResponse>(
      'GET',
      '/dashboard',
      undefined,
      locked.accessToken,
    );
    const archivedDashboard = await request<ErrorResponse>(
      'GET',
      '/dashboard',
      undefined,
      archived.accessToken,
    );
    assert.equal(lockedDashboard.status, 403);
    assert.equal(lockedDashboard.body.error.code, 'ACCOUNT_LOCKED');
    assert.equal(archivedDashboard.status, 403);
    assert.equal(archivedDashboard.body.error.code, 'ACCOUNT_ARCHIVED');
  } finally {
    if (app !== undefined) await app.close();
    if (migration?.isInitialized) await migration.destroy();
    if (created) await administrator.query(`DROP DATABASE \`${database}\``);
    const redis = new Redis({
      host: process.env.REDIS_HOST ?? '127.0.0.1',
      port: Number(process.env.REDIS_PORT ?? 6379),
    });
    let cursor = '0';
    do {
      const [nextCursor, keys] = await redis.scan(
        cursor,
        'MATCH',
        `${rateLimitPrefix}:*`,
        'COUNT',
        100,
      );
      cursor = nextCursor;
      if (keys.length > 0) await redis.del(...keys);
    } while (cursor !== '0');
    await redis.quit();
    await administrator.end();
    if (originalDatabase === undefined) delete process.env.DB_DATABASE;
    else process.env.DB_DATABASE = originalDatabase;
    if (originalAccessSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = originalAccessSecret;
    if (originalQueuePrefix === undefined) delete process.env.ANALYSIS_QUEUE_PREFIX;
    else process.env.ANALYSIS_QUEUE_PREFIX = originalQueuePrefix;
    if (originalRateLimitPrefix === undefined) delete process.env.AUTH_RATE_LIMIT_KEY_PREFIX;
    else process.env.AUTH_RATE_LIMIT_KEY_PREFIX = originalRateLimitPrefix;
  }
}

run()
  .then(() => process.stdout.write('M13 dashboard and navigation verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    process.exitCode = 1;
  });
