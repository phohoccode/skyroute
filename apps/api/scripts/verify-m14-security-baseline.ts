import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';

import { NestFactory } from '@nestjs/core';
import { config as loadEnvironmentFile } from 'dotenv';
import Redis from 'ioredis';
import { sign } from 'jsonwebtoken';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import {
  AnalysisProgressStage,
  FlightAnalysisStatus,
} from '../src/modules/analyses/entities/analysis.enums';
import { FlightAnalysis } from '../src/modules/analyses/entities/flight-analysis.entity';
import {
  FlightLogQualitySource,
  FlightLogQualityStatus,
  FlightLogSourceType,
  PredictionSelectionSource,
} from '../src/modules/flight-logs/entities/flight-log.enums';
import { FlightLog } from '../src/modules/flight-logs/entities/flight-log.entity';
import { FlightPlanStatus } from '../src/modules/flight-plans/entities/flight-plan.enums';
import { FlightPlan } from '../src/modules/flight-plans/entities/flight-plan.entity';
import {
  BatteryStatus,
  UserDroneStatus,
} from '../src/modules/user-drones/entities/user-drone.enums';
import { Battery } from '../src/modules/user-drones/entities/battery.entity';
import { UserDrone } from '../src/modules/user-drones/entities/user-drone.entity';
import { UserRole } from '../src/modules/users/entities/user.enums';
import { scanM14ClientBuild } from './verify-m14-client-bundle';

type AuthenticationResponse = Readonly<{
  accessToken: string;
  refreshToken: string;
  user: Readonly<{ id: string; role: UserRole }>;
}>;
type ErrorEnvelope = Readonly<{
  error: Readonly<{
    code: string;
    correlationId: string;
    message: string;
    retryAfterSeconds?: number;
  }>;
  success: false;
}>;
type HttpResult<T> = Readonly<{
  body: T;
  headers: Headers;
  raw: string;
  status: number;
}>;
type RequestOptions = Readonly<{
  body?: BodyInit | Readonly<Record<string, unknown>>;
  headers?: Readonly<Record<string, string>>;
  token?: string;
}>;

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

const canaries = {
  jwt: 'm14-runtime-jwt-secret-canary-at-least-32-characters',
  password: 'M14 runtime password canary 123!',
  refresh: 'm14-runtime-refresh-query-canary',
} as const;

function addressPort(value: string | AddressInfo | null): number {
  if (value === null || typeof value === 'string') throw new Error('Expected a TCP address');
  return value.port;
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolvePromise);
  });
  const port = addressPort(server.address());
  await new Promise<void>((resolvePromise, reject) =>
    server.close((error) => (error ? reject(error) : resolvePromise())),
  );
  return port;
}

async function waitForWeb(endpoint: string, child: ChildProcess): Promise<void> {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Next exited with code ${child.exitCode}`);
    try {
      const response = await fetch(endpoint);
      if (response.status < 500) return;
    } catch {
      // Next may still be binding its production port.
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 250));
  }
  throw new Error('Next production server did not become ready');
}

async function stopProcess(child: ChildProcess | undefined): Promise<void> {
  if (child === undefined || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([
    new Promise<void>((resolvePromise) => child.once('exit', () => resolvePromise())),
    new Promise<void>((resolvePromise) => setTimeout(resolvePromise, 5_000)),
  ]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

function assertSafeError(result: HttpResult<ErrorEnvelope>, status: number): void {
  assert.equal(result.status, status, result.raw);
  assert.equal(result.body.success, false);
  assert.ok(result.body.error.code);
  assert.ok(result.body.error.correlationId);
  for (const forbidden of [canaries.jwt, canaries.password, canaries.refresh, 'stack']) {
    assert.equal(result.raw.includes(forbidden), false, `${forbidden} leaked in response`);
  }
}

function assertSecurityHeaders(headers: Headers, web: boolean): void {
  const csp = headers.get('content-security-policy');
  assert.ok(csp);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(csp.includes('*'), false);
  assert.equal(csp.includes("'unsafe-eval'"), false);
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.ok(headers.get('referrer-policy'));
  assert.ok(headers.get('permissions-policy'));
  assert.equal(headers.has('x-powered-by'), false);
  if (web) assert.match(csp, /default-src 'self'/);
}

async function deleteRedisPrefix(redis: Redis, prefix: string): Promise<void> {
  let cursor = '0';
  do {
    const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 100);
    cursor = nextCursor;
    if (keys.length > 0) await redis.del(...keys);
  } while (cursor !== '0');
}

async function auditLogCount(dataSource: DataSource): Promise<number> {
  const rows = await dataSource.query<readonly Readonly<{ count: string }>[]>(
    'SELECT COUNT(*) AS count FROM audit_logs',
  );
  return Number(rows[0]?.count ?? 0);
}

async function run(): Promise<void> {
  scanM14ClientBuild();
  const suffix = `${process.pid}-${Date.now()}`;
  const database = `skyroute_m14_security_${process.pid}_${Date.now()}`;
  assert.match(database, /^skyroute_m14_security_\d+_\d+$/);
  const authPrefix = `skyroute:m14:${suffix}:auth`;
  const securityPrefix = `skyroute:m14:${suffix}:security`;
  const queuePrefix = `skyroute:m14:${suffix}:queue`;
  const allowedOrigin = 'https://m14-verifier.example.test';
  const environment = {
    ANALYSIS_RATE_LIMIT_AUXILIARY_LIMIT: '20',
    ANALYSIS_RATE_LIMIT_CREATE_LIMIT: '2',
    ANALYSIS_RATE_LIMIT_RETRY_LIMIT: '10',
    ANALYSIS_WORKER_ENABLED: 'false',
    AUTH_RATE_LIMIT_CHANGE_PASSWORD_LIMIT: '10',
    AUTH_RATE_LIMIT_KEY_PREFIX: authPrefix,
    AUTH_RATE_LIMIT_LOGIN_LIMIT: '20',
    AUTH_RATE_LIMIT_REFRESH_LIMIT: '20',
    AUTH_RATE_LIMIT_REGISTER_LIMIT: '20',
    DB_DATABASE: database,
    FLIGHT_LOG_PROCESSING_QUEUE_PREFIX: queuePrefix,
    FLIGHT_LOG_PROCESSING_WORKER_ENABLED: 'false',
    JWT_ACCESS_SECRET: canaries.jwt,
    SECURITY_RATE_LIMIT_KEY_PREFIX: securityPrefix,
    UPLOAD_RATE_LIMIT_CSV_LIMIT: '2',
    UPLOAD_RATE_LIMIT_RESTRICTED_ZONE_LIMIT: '2',
    WEB_ORIGIN: allowedOrigin,
  } as const;
  const originalEnvironment = Object.fromEntries(
    Object.keys(environment).map((key) => [key, process.env[key]]),
  ) as Readonly<Record<string, string | undefined>>;
  Object.assign(process.env, environment);

  const databaseOptions = createDatabaseOptions(process.env);
  const administrator = await createConnection({
    host: databaseOptions.host,
    password: databaseOptions.password,
    port: databaseOptions.port,
    user: databaseOptions.username,
  });
  let api: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
  let migration: DataSource | undefined;
  let nextProcess: ChildProcess | undefined;
  let created = false;
  let nextOutput = '';
  let capturedLogs = '';
  const originalStdout = process.stdout.write.bind(process.stdout);
  const originalStderr = process.stderr.write.bind(process.stderr);

  try {
    await administrator.query(
      `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    created = true;
    migration = new DataSource(createDatabaseOptions(process.env));
    await migration.initialize();
    await migration.runMigrations();
    assert.equal(await migration.showMigrations(), false);
    await migration.destroy();
    migration = undefined;

    const { AppModule } = await import('../src/app.module');
    const { configureApiApplication } = await import('../src/bootstrap');
    api = await NestFactory.create(AppModule, { bufferLogs: true });
    configureApiApplication(api);
    await api.listen(0, '127.0.0.1');
    const server = api.getHttpServer() as unknown as { address(): string | AddressInfo | null };
    const apiEndpoint = `http://127.0.0.1:${addressPort(server.address())}`;
    const dataSource = api.get(DataSource);

    process.stdout.write = (chunk: string | Uint8Array): boolean => {
      capturedLogs += chunk.toString();
      return true;
    };
    process.stderr.write = (chunk: string | Uint8Array): boolean => {
      capturedLogs += chunk.toString();
      return true;
    };

    let requestNumber = 0;
    const request = async <T>(
      method: 'DELETE' | 'GET' | 'OPTIONS' | 'PATCH' | 'POST' | 'PUT',
      path: string,
      options: RequestOptions = {},
    ): Promise<HttpResult<T>> => {
      requestNumber += 1;
      const isJson =
        options.body !== undefined &&
        !(options.body instanceof FormData) &&
        typeof options.body !== 'string';
      const response = await fetch(`${apiEndpoint}${path}`, {
        method,
        headers: {
          ...(isJson ? { 'content-type': 'application/json' } : {}),
          ...(options.token === undefined ? {} : { authorization: `Bearer ${options.token}` }),
          'x-correlation-id': `m14-runtime-${requestNumber}`,
          ...options.headers,
        },
        ...(options.body === undefined
          ? {}
          : { body: isJson ? JSON.stringify(options.body) : (options.body as BodyInit) }),
      });
      const raw = await response.text();
      let body: T;
      try {
        body = JSON.parse(raw) as T;
      } catch {
        body = raw as T;
      }
      return { body, headers: response.headers, raw, status: response.status };
    };
    const register = async (email: string, displayName: string): Promise<string> => {
      const result = await request<Readonly<{ id: string }>>('POST', '/auth/register', {
        body: { displayName, email, password: canaries.password },
      });
      assert.equal(result.status, 201, result.raw);
      return result.body.id;
    };
    const login = async (email: string, password: string = canaries.password) => {
      const result = await request<AuthenticationResponse>('POST', '/auth/login', {
        body: { email, password },
      });
      assert.equal(result.status, 200, result.raw);
      return result.body;
    };

    const health = await request<unknown>('GET', '/health', {
      headers: { origin: allowedOrigin },
    });
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('access-control-allow-origin'), allowedOrigin);
    assert.notEqual(health.headers.get('access-control-allow-credentials'), 'true');
    assert.deepEqual(
      new Set(
        (health.headers.get('access-control-expose-headers') ?? '')
          .split(',')
          .map((header) => header.trim().toLowerCase()),
      ),
      new Set(['retry-after', 'x-correlation-id']),
    );
    assertSecurityHeaders(health.headers, false);
    const spoofedOrigin = await request<unknown>('GET', '/health', {
      headers: { origin: `${allowedOrigin}.evil.example` },
    });
    assert.equal(spoofedOrigin.headers.has('access-control-allow-origin'), false);
    const preflight = await request<unknown>('OPTIONS', '/auth/login', {
      headers: {
        origin: allowedOrigin,
        'access-control-request-headers': 'authorization,content-type,x-correlation-id',
        'access-control-request-method': 'POST',
      },
    });
    assert.equal(preflight.status, 204);
    assert.match(preflight.headers.get('access-control-allow-methods') ?? '', /POST/);
    assert.match(preflight.headers.get('access-control-allow-headers') ?? '', /Authorization/i);

    const ownerEmail = `m14-owner-${suffix}@example.test`;
    const userEmail = `m14-user-${suffix}@example.test`;
    const adminEmail = `m14-admin-${suffix}@example.test`;
    const ownerId = await register(ownerEmail, 'M14 Owner');
    const userId = await register(userEmail, 'M14 User');
    const adminId = await register(adminEmail, 'M14 Admin');
    await dataSource.query('UPDATE users SET role = ? WHERE id = ?', [UserRole.ADMIN, adminId]);
    let owner = await login(ownerEmail);
    const user = await login(userEmail);
    const admin = await login(adminEmail);
    assert.equal(admin.user.role, UserRole.ADMIN);

    const drone = await dataSource.getRepository(UserDrone).save(
      dataSource.getRepository(UserDrone).create({
        archivedAt: null,
        customSpecs: {
          cruiseSpeedMps: 12,
          maxSpeedMps: 18,
          maxWindSpeedMps: 10,
          nominalFlightMinutes: 30,
          weightKg: 1.2,
        },
        displayName: 'M14 private drone',
        droneModel: null,
        droneModelId: null,
        isCustomConfiguration: true,
        ownerId,
        status: UserDroneStatus.ACTIVE,
      }),
    );
    const battery = await dataSource.getRepository(Battery).save(
      dataSource.getRepository(Battery).create({
        archivedAt: null,
        capacity: '5000.000',
        cycleCount: 1,
        healthPercent: '100.00',
        name: 'M14 private battery',
        status: BatteryStatus.ACTIVE,
        userDroneId: drone.id,
      }),
    );
    const plan = await dataSource.getRepository(FlightPlan).save(
      dataSource.getRepository(FlightPlan).create({
        archivedAt: null,
        batteryId: battery.id,
        name: 'M14 private flight plan',
        ownerId,
        reservePercent: '20.00',
        routeGeometry: null,
        routeVersion: 0,
        scheduledAt: new Date(Date.now() + 86_400_000),
        status: FlightPlanStatus.DRAFT,
        userDroneId: drone.id,
      }),
    );
    const analysis = await dataSource.getRepository(FlightAnalysis).save(
      dataSource.getRepository(FlightAnalysis).create({
        attemptCount: 1,
        attemptNumber: 1,
        completedAt: null,
        executionCapabilities: null,
        failedAt: new Date(),
        failureCode: 'M14_FIXTURE',
        failureMessage: 'Safe verifier fixture',
        flightPlanId: plan.id,
        idempotencyKey: 'a'.repeat(64),
        inputHash: 'b'.repeat(64),
        inputSnapshot: {} as FlightAnalysis['inputSnapshot'],
        jobContractVersion: 'analysis-job-v1',
        jobId: null,
        lifecycleVersion: 1,
        progressPercent: 100,
        progressStage: AnalysisProgressStage.FAILED,
        queuedAt: new Date(),
        retryOfAnalysisId: null,
        routeCalculationVersion: 'route-calculation-v1',
        routeVersion: 0,
        ruleVersion: 'm14-fixture-v1',
        safetyRuleResolvedAt: null,
        safetyRuleSetHash: null,
        safetyRuleSetId: null,
        startedAt: new Date(),
        status: FlightAnalysisStatus.FAILED,
      }),
    );
    const flightLog = await dataSource.getRepository(FlightLog).save(
      dataSource.getRepository(FlightLog).create({
        actualBatteryConsumedPercent: null,
        actualBatteryEndPercent: null,
        actualBatteryStartPercent: null,
        actualDistanceMeters: null,
        actualDurationSeconds: null,
        analysisId: analysis.id,
        archivedAt: null,
        endedAt: null,
        flightPlanId: plan.id,
        notes: null,
        originalFileReference: null,
        ownerId,
        predictionSelectionSource: PredictionSelectionSource.EXPLICIT,
        predictionSnapshot: null,
        processingRevision: 1,
        qualityNotes: null,
        qualityReasonCode: 'M14_FIXTURE',
        qualitySource: FlightLogQualitySource.SYSTEM,
        qualityStatus: FlightLogQualityStatus.INCOMPLETE,
        qualityUpdatedAt: new Date(),
        schemaVersion: 'flight-log-schema-mvp-v1',
        sourceType: FlightLogSourceType.MANUAL,
        startedAt: new Date(),
        title: 'M14 private flight log',
        validationSummary: { source: 'm14-verifier' },
      }),
    );

    const countsBefore = {
      analyses: await dataSource.getRepository(FlightAnalysis).count(),
      audit: await auditLogCount(dataSource),
      batteries: await dataSource.getRepository(Battery).count(),
      drones: await dataSource.getRepository(UserDrone).count(),
      logs: await dataSource.getRepository(FlightLog).count(),
      plans: await dataSource.getRepository(FlightPlan).count(),
    };
    const foreignRequests = [
      request<ErrorEnvelope>('GET', `/drones/${drone.id}`, { token: user.accessToken }),
      request<ErrorEnvelope>('PATCH', `/drones/${drone.id}`, {
        body: { displayName: 'Forbidden update' },
        token: user.accessToken,
      }),
      request<ErrorEnvelope>('DELETE', `/drones/${drone.id}`, { token: user.accessToken }),
      request<ErrorEnvelope>('POST', `/drones/${drone.id}/batteries`, {
        body: { capacityMilliampHours: 4500, name: 'Forbidden battery' },
        token: user.accessToken,
      }),
      request<ErrorEnvelope>('GET', `/batteries/${battery.id}`, { token: user.accessToken }),
      request<ErrorEnvelope>('PATCH', `/batteries/${battery.id}`, {
        body: { name: 'Forbidden update' },
        token: user.accessToken,
      }),
      request<ErrorEnvelope>('DELETE', `/batteries/${battery.id}`, { token: user.accessToken }),
      request<ErrorEnvelope>('GET', `/flight-plans/${plan.id}`, { token: user.accessToken }),
      request<ErrorEnvelope>('PATCH', `/flight-plans/${plan.id}`, {
        body: { name: 'Forbidden update' },
        token: user.accessToken,
      }),
      request<ErrorEnvelope>('DELETE', `/flight-plans/${plan.id}`, { token: user.accessToken }),
      request<ErrorEnvelope>('POST', `/flight-plans/${plan.id}/clone`, {
        token: user.accessToken,
      }),
      request<ErrorEnvelope>('PUT', `/flight-plans/${plan.id}/waypoints`, {
        body: { expectedRouteVersion: 0, waypoints: [] },
        token: user.accessToken,
      }),
      request<ErrorEnvelope>('GET', `/flight-plans/${plan.id}/route-calculation`, {
        token: user.accessToken,
      }),
      request<ErrorEnvelope>('GET', `/flight-plans/${plan.id}/report`, {
        token: user.accessToken,
      }),
      request<ErrorEnvelope>('POST', `/flight-plans/${plan.id}/ready`, {
        body: { analysisId: analysis.id, expectedRouteVersion: 0 },
        token: user.accessToken,
      }),
      request<ErrorEnvelope>('GET', `/analyses/${analysis.id}`, { token: user.accessToken }),
      request<ErrorEnvelope>('POST', `/analyses/${analysis.id}/retry`, {
        token: user.accessToken,
      }),
      request<ErrorEnvelope>('GET', `/flight-logs/${flightLog.id}`, {
        token: user.accessToken,
      }),
      request<ErrorEnvelope>('PATCH', `/flight-logs/${flightLog.id}`, {
        body: { title: 'Forbidden update' },
        token: user.accessToken,
      }),
      request<ErrorEnvelope>('POST', `/flight-logs/${flightLog.id}/confirm`, {
        token: user.accessToken,
      }),
      request<ErrorEnvelope>('POST', `/flight-logs/${flightLog.id}/mark-invalid`, {
        body: { reasonCode: 'USER_REPORTED_INACCURATE' },
        token: user.accessToken,
      }),
      request<ErrorEnvelope>('POST', '/flight-logs', {
        body: {
          flightPlanId: plan.id,
          startedAt: new Date().toISOString(),
          title: 'Forbidden manual log',
        },
        token: user.accessToken,
      }),
    ];
    for (const result of await Promise.all(foreignRequests)) assertSafeError(result, 404);

    const upload = new FormData();
    upload.set('flightPlanId', plan.id);
    upload.set('schemaVersion', 'flight-log-csv-mvp-v1');
    upload.set('title', 'Foreign verifier upload');
    upload.set(
      'file',
      new Blob(
        [
          'timestamp,latitude,longitude,altitude_meters,battery_percent\n2026-01-01T00:00:00.000Z,10,106,20,100\n',
        ],
        { type: 'text/csv' },
      ),
      'foreign.csv',
    );
    const foreignUpload = await request<ErrorEnvelope>('POST', '/flight-logs/upload', {
      body: upload,
      token: user.accessToken,
    });
    assertSafeError(foreignUpload, 404);

    assert.deepEqual(
      {
        analyses: await dataSource.getRepository(FlightAnalysis).count(),
        audit: await auditLogCount(dataSource),
        batteries: await dataSource.getRepository(Battery).count(),
        drones: await dataSource.getRepository(UserDrone).count(),
        logs: await dataSource.getRepository(FlightLog).count(),
        plans: await dataSource.getRepository(FlightPlan).count(),
      },
      countsBefore,
    );

    for (const path of ['/admin/me', '/admin/users', '/admin/drone-models']) {
      assertSafeError(await request<ErrorEnvelope>('GET', path, { token: user.accessToken }), 403);
    }
    assertSafeError(
      await request<ErrorEnvelope>('POST', `/admin/users/${ownerId}/actions/lock`, {
        body: {
          actorId: adminId,
          expectedUpdatedAt: new Date().toISOString(),
          reasonCode: 'OTHER',
        },
        headers: { 'x-role': 'ADMIN' },
        token: user.accessToken,
      }),
      403,
    );
    assertSafeError(
      await request<ErrorEnvelope>('PATCH', '/auth/me', {
        body: { displayName: 'M14 User', ownerId, role: 'ADMIN', status: 'ACTIVE' },
        token: user.accessToken,
      }),
      400,
    );
    const forgedRoleToken = sign({ role: UserRole.ADMIN, sid: 'forged-session' }, canaries.jwt, {
      algorithm: 'HS256',
      expiresIn: 300,
      subject: userId,
    });
    assertSafeError(
      await request<ErrorEnvelope>('GET', '/admin/users', { token: forgedRoleToken }),
      401,
    );

    const queryAccess = await request<ErrorEnvelope>(
      'GET',
      `/auth/me?access_token=${encodeURIComponent(user.accessToken)}`,
    );
    assertSafeError(queryAccess, 401);
    const queryRefresh = await request<ErrorEnvelope>(
      'POST',
      `/auth/refresh?refreshToken=${canaries.refresh}`,
      { body: {} },
    );
    assertSafeError(queryRefresh, 400);
    assertSafeError(
      await request<ErrorEnvelope>('GET', '/auth/me', { token: `${user.accessToken}tampered` }),
      401,
    );
    const expiredToken = sign({ role: UserRole.USER, sid: 'expired-session' }, canaries.jwt, {
      algorithm: 'HS256',
      expiresIn: -1,
      subject: userId,
    });
    assertSafeError(await request<ErrorEnvelope>('GET', '/auth/me', { token: expiredToken }), 401);

    const rotation = await request<AuthenticationResponse>('POST', '/auth/refresh', {
      body: { refreshToken: user.refreshToken },
    });
    assert.equal(rotation.status, 200, rotation.raw);
    const rotatedUserAccessToken = rotation.body.accessToken;
    assertSafeError(
      await request<ErrorEnvelope>('POST', '/auth/refresh', {
        body: { refreshToken: user.refreshToken },
      }),
      401,
    );
    const concurrentSource = await login(ownerEmail);
    const concurrent = await Promise.all([
      request<AuthenticationResponse | ErrorEnvelope>('POST', '/auth/refresh', {
        body: { refreshToken: concurrentSource.refreshToken },
      }),
      request<AuthenticationResponse | ErrorEnvelope>('POST', '/auth/refresh', {
        body: { refreshToken: concurrentSource.refreshToken },
      }),
    ]);
    assert.deepEqual(concurrent.map((result) => result.status).toSorted(), [200, 401]);

    const logoutSession = await login(ownerEmail);
    const logout = await request<Readonly<{ success: true }>>('POST', '/auth/logout', {
      token: logoutSession.accessToken,
    });
    assert.equal(logout.status, 200);
    assertSafeError(
      await request<ErrorEnvelope>('POST', '/auth/refresh', {
        body: { refreshToken: logoutSession.refreshToken },
      }),
      401,
    );
    assertSafeError(
      await request<ErrorEnvelope>('GET', '/auth/me', { token: logoutSession.accessToken }),
      401,
    );

    owner = await login(ownerEmail);
    const changedPassword = `${canaries.password} changed`;
    const changed = await request<Readonly<{ success: true }>>('POST', '/auth/change-password', {
      body: { currentPassword: canaries.password, newPassword: changedPassword },
      token: owner.accessToken,
    });
    assert.equal(changed.status, 200, changed.raw);
    assertSafeError(
      await request<ErrorEnvelope>('POST', '/auth/refresh', {
        body: { refreshToken: owner.refreshToken },
      }),
      401,
    );
    assertSafeError(
      await request<ErrorEnvelope>('GET', '/auth/me', { token: owner.accessToken }),
      401,
    );

    owner = await login(ownerEmail, changedPassword);
    const ownerDetail = await request<Readonly<{ updatedAt: string }>>(
      'GET',
      `/admin/users/${ownerId}`,
      { token: admin.accessToken },
    );
    assert.equal(ownerDetail.status, 200, ownerDetail.raw);
    const locked = await request<Readonly<{ updatedAt: string }>>(
      'POST',
      `/admin/users/${ownerId}/actions/lock`,
      {
        body: {
          expectedUpdatedAt: ownerDetail.body.updatedAt,
          reasonCode: 'SECURITY',
        },
        token: admin.accessToken,
      },
    );
    assert.equal(locked.status, 201, locked.raw);
    assertSafeError(
      await request<ErrorEnvelope>('GET', '/auth/me', { token: owner.accessToken }),
      401,
    );
    assertSafeError(
      await request<ErrorEnvelope>('POST', '/auth/refresh', {
        body: { refreshToken: owner.refreshToken },
      }),
      401,
    );
    const unlocked = await request<Readonly<{ updatedAt: string }>>(
      'POST',
      `/admin/users/${ownerId}/actions/unlock`,
      {
        body: { expectedUpdatedAt: locked.body.updatedAt, reasonCode: 'SECURITY' },
        token: admin.accessToken,
      },
    );
    assert.equal(unlocked.status, 201, unlocked.raw);
    owner = await login(ownerEmail, changedPassword);
    const unlockedOwnerDetail = await request<Readonly<{ updatedAt: string }>>(
      'GET',
      `/admin/users/${ownerId}`,
      { token: admin.accessToken },
    );
    assert.equal(unlockedOwnerDetail.status, 200, unlockedOwnerDetail.raw);
    const archived = await request<Readonly<{ updatedAt: string }>>(
      'POST',
      `/admin/users/${ownerId}/actions/archive`,
      {
        body: { expectedUpdatedAt: unlockedOwnerDetail.body.updatedAt, reasonCode: 'SECURITY' },
        token: admin.accessToken,
      },
    );
    assert.equal(archived.status, 201, archived.raw);
    assertSafeError(
      await request<ErrorEnvelope>('GET', '/auth/me', { token: owner.accessToken }),
      401,
    );

    let analysisLimited: HttpResult<ErrorEnvelope> | undefined;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const result = await request<ErrorEnvelope>('POST', `/flight-plans/${plan.id}/analyses`, {
        body: {},
        token: rotatedUserAccessToken,
      });
      if (attempt < 2) assertSafeError(result, 404);
      else analysisLimited = result;
    }
    assert.ok(analysisLimited);
    assertSafeError(analysisLimited, 429);
    assert.equal(analysisLimited.body.error.code, 'ANALYSIS_RATE_LIMITED');
    assert.ok(analysisLimited.body.error.retryAfterSeconds);
    assert.ok(analysisLimited.headers.get('retry-after'));

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const form = new FormData();
      const uploadResult = await request<ErrorEnvelope>('POST', '/flight-logs/upload', {
        body: form,
        token: rotatedUserAccessToken,
      });
      if (attempt === 0) assertSafeError(uploadResult, 400);
      else {
        assertSafeError(uploadResult, 429);
        assert.equal(uploadResult.body.error.code, 'UPLOAD_RATE_LIMITED');
        assert.ok(uploadResult.headers.get('retry-after'));
      }
    }

    let loginLimited: HttpResult<ErrorEnvelope> | undefined;
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const result = await request<ErrorEnvelope>('POST', '/auth/login', {
        body: { email: `missing-${suffix}@example.test`, password: canaries.password },
      });
      if (result.status === 429) {
        loginLimited = result;
        break;
      }
      assert.equal(result.status, 401, result.raw);
    }
    assert.ok(loginLimited, 'Expected login rate limit to be reached');
    assert.equal(loginLimited.body.error.code, 'AUTH_RATE_LIMITED');
    assert.ok(loginLimited.body.error.retryAfterSeconds);
    assert.ok(loginLimited.headers.get('retry-after'));

    process.stdout.write = originalStdout;
    process.stderr.write = originalStderr;
    const forbiddenLogValues = [
      canaries.jwt,
      canaries.password,
      canaries.refresh,
      user.accessToken,
      user.refreshToken,
      forgedRoleToken,
      expiredToken,
      'Authorization: Bearer',
    ];
    for (const value of forbiddenLogValues) {
      assert.equal(capturedLogs.includes(value), false, 'Sensitive value leaked into API logs');
    }
    assert.match(capturedLogs, /correlationId/);

    const webPort = await freePort();
    const webRoot = resolve(process.cwd(), '../web');
    const nextBinary = resolve(webRoot, 'node_modules/next/dist/bin/next');
    nextProcess = spawn(
      process.execPath,
      [nextBinary, 'start', webRoot, '--hostname', '127.0.0.1', '--port', String(webPort)],
      { env: { ...process.env, NODE_ENV: 'production' }, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const collectOutput = (chunk: Buffer) => {
      nextOutput = `${nextOutput}${chunk.toString()}`.slice(-50_000);
    };
    nextProcess.stdout?.on('data', collectOutput);
    nextProcess.stderr?.on('data', collectOutput);
    const webEndpoint = `http://127.0.0.1:${webPort}`;
    try {
      await waitForWeb(webEndpoint, nextProcess);
    } catch (error) {
      throw new Error(`${error instanceof Error ? error.message : String(error)}\n${nextOutput}`);
    }
    for (const path of ['/', '/login', '/dashboard', '/admin', '/m14-missing-route']) {
      const response = await fetch(`${webEndpoint}${path}`, { redirect: 'manual' });
      assert.ok(response.status >= 200 && response.status < 500, `${path}: ${response.status}`);
      assertSecurityHeaders(response.headers, true);
      const html = await response.text();
      for (const value of [canaries.jwt, canaries.password, canaries.refresh]) {
        assert.equal(html.includes(value), false, `Canary leaked into ${path}`);
      }
    }
    for (const value of [canaries.jwt, canaries.password, canaries.refresh]) {
      assert.equal(nextOutput.includes(value), false, 'Canary leaked into Next output');
    }
  } finally {
    process.stdout.write = originalStdout;
    process.stderr.write = originalStderr;
    await stopProcess(nextProcess);
    if (api !== undefined) await api.close();
    if (migration?.isInitialized) await migration.destroy();
    const redis = new Redis({
      host: process.env.REDIS_HOST ?? '127.0.0.1',
      password: process.env.REDIS_PASSWORD || undefined,
      port: Number(process.env.REDIS_PORT ?? 6379),
    });
    await deleteRedisPrefix(redis, authPrefix);
    await deleteRedisPrefix(redis, securityPrefix);
    await deleteRedisPrefix(redis, queuePrefix);
    await redis.quit();
    if (created) await administrator.query(`DROP DATABASE \`${database}\``);
    await administrator.end();
    for (const [key, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

run()
  .then(() => process.stdout.write('M14 security baseline verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
  });
