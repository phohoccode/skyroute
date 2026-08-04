import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { NestFactory } from '@nestjs/core';
import { config as loadEnvironmentFile } from 'dotenv';
import Redis from 'ioredis';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { SAFETY_RULE_SET_VERSION_MVP_SCORING } from '../src/modules/safety-rules/safety-rule.types';
import { seedSafetyRules } from '../src/modules/safety-rules/safety-rule.seed';

type AuthResponse = Readonly<{
  accessToken: string;
  user: Readonly<{ id: string }>;
}>;

type IdResponse = Readonly<{ id: string }>;

type FlightPlanResponse = Readonly<{
  id: string;
  reservePercent: string;
  routeVersion: number;
}>;

type AnalysisSubmissionResponse = Readonly<{
  flightPlanId: string;
  id: string;
  progressPercent: number;
  progressStage: string;
  routeVersion: number;
  status: string;
}>;

type BatteryAnalysisResponse = Readonly<{
  estimate: Readonly<{
    confidence: Readonly<{ level: string; reasons: readonly string[]; score: number | null }>;
    factorBreakdown: Readonly<Record<string, unknown>>;
    formulaVersion: string;
    reserve: Readonly<{
      expectedMarginPercent: number | null;
      percent: number;
      thresholdPercent: number;
      upperMarginPercent: number | null;
    }>;
  }> | null;
  timeline: readonly Readonly<{
    eventOrder: number;
    eventType: string;
    expectedRemainingPercent: number;
    expectedReserveMarginPercent: number;
    expectedRemainingFraction: number;
    timelineKey: string;
    upperRemainingFraction: number;
    upperRemainingPercent: number;
    upperReserveMarginPercent: number;
    waypointOrder: number | null;
  }>[];
}>;

type ApiErrorResponse = Readonly<{
  error: Readonly<{ code: string; message: string }>;
  success: false;
}>;

type HttpResponse<T> = Readonly<{ body: T; status: number }>;
type SqlRow = Readonly<Record<string, unknown>>;

const accessSecret = 'm5-foundation-jwt-access-secret-at-least-32-characters';
const scheduledAt = new Date(Date.now() + 2 * 60 * 60 * 1_000).toISOString();

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

function getAddress(value: string | AddressInfo | null): AddressInfo {
  if (value === null || typeof value === 'string') {
    throw new Error('Expected a TCP address from the Nest test app');
  }

  return value;
}

async function json<T>(response: Response): Promise<HttpResponse<T>> {
  return { body: (await response.json()) as T, status: response.status };
}

function asRows(value: unknown): readonly SqlRow[] {
  if (!Array.isArray(value) || !value.every((row) => typeof row === 'object' && row !== null)) {
    throw new Error('Expected SQL rows');
  }

  return value as readonly SqlRow[];
}

async function deleteRedisPrefix(redis: Redis, prefix: string): Promise<void> {
  let cursor = '0';
  do {
    const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', `${prefix}:*`, 'COUNT', 200);
    cursor = nextCursor;
    if (keys.length > 0) await redis.del(...keys);
  } while (cursor !== '0');
}

function schema(rows: readonly SqlRow[]): string {
  const value = rows[0]?.['Create Table'];
  if (typeof value !== 'string') throw new Error('Expected SHOW CREATE TABLE output');

  return value;
}

function weatherFixturePayload(): string {
  const firstHour = new Date();
  firstHour.setUTCMinutes(0, 0, 0);
  const time = Array.from({ length: 48 }, (_, index) =>
    new Date(firstHour.getTime() + index * 3_600_000).toISOString().slice(0, 16),
  );
  const values = time.map(() => 1);

  return JSON.stringify({
    hourly: {
      apparent_temperature: values,
      cloud_cover: values,
      precipitation: values,
      precipitation_probability: values,
      pressure_msl: time.map(() => 1_010),
      rain: values.map(() => 0),
      relative_humidity_2m: time.map(() => 50),
      snowfall: values.map(() => 0),
      temperature_2m: time.map(() => 25),
      time,
      visibility: time.map(() => 10_000),
      weather_code: values.map(() => 0),
      wind_direction_10m: time.map(() => 180),
      wind_gusts_10m: time.map(() => 3),
      wind_speed_10m: time.map(() => 2),
    },
    hourly_units: {
      apparent_temperature: '°C',
      cloud_cover: '%',
      precipitation: 'mm',
      precipitation_probability: '%',
      pressure_msl: 'hPa',
      relative_humidity_2m: '%',
      temperature_2m: '°C',
      visibility: 'm',
      wind_direction_10m: '°',
      wind_gusts_10m: 'm/s',
      wind_speed_10m: 'm/s',
    },
    latitude: 10.7626,
    longitude: 106.6602,
    timezone: 'GMT',
  });
}

async function startWeatherFixture(): Promise<Server> {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(weatherFixturePayload());
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return server;
}

async function waitFor<T>(
  predicate: () => Promise<T | undefined>,
  description: string,
): Promise<T> {
  const deadline = Date.now() + 10_000;

  while (Date.now() < deadline) {
    const value = await predicate();
    if (value !== undefined) return value;
    await new Promise<void>((resolve) => setTimeout(resolve, 50));
  }

  throw new Error(`Timed out while waiting for ${description}`);
}

function firstJsonDifference(left: unknown, right: unknown, path = '$'): string | undefined {
  if (Object.is(left, right)) return undefined;
  if (typeof left !== typeof right || left === null || right === null) return path;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return path;
    for (let index = 0; index < left.length; index += 1) {
      const difference = firstJsonDifference(left[index], right[index], `${path}[${index}]`);
      if (difference !== undefined) return difference;
    }
    return undefined;
  }
  if (typeof left !== 'object' || typeof right !== 'object') return path;

  const leftRecord = left as Readonly<Record<string, unknown>>;
  const rightRecord = right as Readonly<Record<string, unknown>>;
  const keys = [...new Set([...Object.keys(leftRecord), ...Object.keys(rightRecord)])].toSorted();
  for (const key of keys) {
    const difference = firstJsonDifference(leftRecord[key], rightRecord[key], `${path}.${key}`);
    if (difference !== undefined) return difference;
  }

  return undefined;
}

async function run(): Promise<void> {
  const database = `skyroute_m5_${process.pid}_${Date.now()}`;
  const analysisIdBase = Date.now() * 1_000 + process.pid;
  assert.match(database, /^skyroute_m5_\d+_\d+$/);
  const originalDatabase = process.env.DB_DATABASE;
  const originalAccessSecret = process.env.JWT_ACCESS_SECRET;
  const originalRateLimitKeyPrefix = process.env.AUTH_RATE_LIMIT_KEY_PREFIX;
  const originalSecurityRateLimitKeyPrefix = process.env.SECURITY_RATE_LIMIT_KEY_PREFIX;
  const originalQueuePrefix = process.env.ANALYSIS_QUEUE_PREFIX;
  const originalWorkerEnabled = process.env.ANALYSIS_WORKER_ENABLED;
  const originalWeatherApiBaseUrl = process.env.WEATHER_API_BASE_URL;
  const rateLimitKeyPrefix = `skyroute:m5:${database}:rate-limit`;
  const securityRateLimitKeyPrefix = `skyroute:m5:${database}:security-rate-limit`;
  const queuePrefix = `skyroute:m5:${database}:queue`;
  process.env.JWT_ACCESS_SECRET = accessSecret;
  process.env.AUTH_RATE_LIMIT_KEY_PREFIX = rateLimitKeyPrefix;
  process.env.SECURITY_RATE_LIMIT_KEY_PREFIX = securityRateLimitKeyPrefix;
  process.env.ANALYSIS_QUEUE_PREFIX = queuePrefix;
  process.env.ANALYSIS_WORKER_ENABLED = 'false';
  const options = createDatabaseOptions(process.env);
  const administrator = await createConnection({
    host: options.host,
    password: options.password,
    port: options.port,
    user: options.username,
  });
  let migration: DataSource | undefined;
  let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
  let redis: Redis | undefined;
  let weatherFixture: Server | undefined;
  let databaseCreated = false;

  try {
    await administrator.query(
      `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    databaseCreated = true;
    migration = new DataSource(createDatabaseOptions({ ...process.env, DB_DATABASE: database }));
    await migration.initialize();
    await migration.runMigrations();
    await seedSafetyRules(migration);
    assert.equal(await migration.showMigrations(), false);

    const analysisSchema = schema(
      asRows(await migration.query('SHOW CREATE TABLE `flight_analyses`')),
    );
    const segmentSchema = schema(
      asRows(await migration.query('SHOW CREATE TABLE `analysis_segments`')),
    );
    const findingSchema = schema(
      asRows(await migration.query('SHOW CREATE TABLE `risk_findings`')),
    );
    const providerSchema = schema(
      asRows(await migration.query('SHOW CREATE TABLE `analysis_provider_snapshots`')),
    );
    assert.match(analysisSchema, /ENGINE=InnoDB/i);
    assert.match(analysisSchema, /input_hash.*char\(64\)/i);
    assert.match(analysisSchema, /QUEUED.*RUNNING.*COMPLETED.*FAILED/i);
    assert.match(analysisSchema, /idempotency_key.*char\(64\)/i);
    assert.match(analysisSchema, /progress_percent.*tinyint/i);
    assert.match(segmentSchema, /UNIQUE KEY.*flight_analysis_id.*segment_index/i);
    assert.doesNotMatch(segmentSchema, /waypoint_id/i);
    assert.match(findingSchema, /POINT.*SRID 4326/i);
    assert.match(providerSchema, /freshness_status/i);
    assert.doesNotMatch(providerSchema, /raw_payload|secret|api_key/i);

    await migration.undoLastMigration();
    await migration.undoLastMigration();
    assert.equal(await migration.showMigrations(), true);
    await migration.runMigrations();
    await seedSafetyRules(migration);
    assert.equal(await migration.showMigrations(), false);
    await migration.query(`ALTER TABLE \`flight_analyses\` AUTO_INCREMENT = ${analysisIdBase}`);
    await migration.destroy();
    migration = undefined;

    process.env.DB_DATABASE = database;
    redis = new Redis({
      host: process.env.REDIS_HOST ?? '127.0.0.1',
      lazyConnect: true,
      maxRetriesPerRequest: 0,
      port: Number(process.env.REDIS_PORT ?? 6379),
    });
    await redis.connect();
    weatherFixture = await startWeatherFixture();
    process.env.WEATHER_API_BASE_URL = `http://127.0.0.1:${getAddress(weatherFixture.address()).port}/v1/forecast`;
    const { AppModule } = await import('../src/app.module');
    const { StructuredLoggerService } =
      await import('../src/common/logging/structured-logger.service');
    const { AnalysisSnapshotService } =
      await import('../src/modules/analyses/analysis-snapshot.service');
    const { AnalysisQueueService } = await import('../src/modules/analyses/analysis-queue.service');
    const { AnalysisWorkerService } =
      await import('../src/modules/analyses/analysis-worker.service');
    const { BatteryAnalysisPersistenceService } =
      await import('../src/modules/battery-estimation/battery-analysis-persistence.service');
    const { BatteryEstimationService } =
      await import('../src/modules/battery-estimation/battery-estimation.service');
    const { AnalysisProviderSnapshot } =
      await import('../src/modules/analyses/entities/analysis-provider-snapshot.entity');
    const { AnalysisWeatherSnapshot } =
      await import('../src/modules/analyses/entities/analysis-weather-snapshot.entity');
    const { AnalysisSegment } =
      await import('../src/modules/analyses/entities/analysis-segment.entity');
    const { FlightAnalysis } =
      await import('../src/modules/analyses/entities/flight-analysis.entity');
    const {
      AnalysisProgressStage,
      AnalysisProviderType,
      FlightAnalysisStatus,
      ProviderFreshnessStatus,
      RiskFindingSeverity,
    } = await import('../src/modules/analyses/entities/analysis.enums');
    const { FlightPlan } = await import('../src/modules/flight-plans/entities/flight-plan.entity');
    const { FlightPlanStatus } =
      await import('../src/modules/flight-plans/entities/flight-plan.enums');
    const { RiskFinding } = await import('../src/modules/analyses/entities/risk-finding.entity');
    const { DroneModel } = await import('../src/modules/drone-catalog/entities/drone-model.entity');
    const { DroneModelStatus } =
      await import('../src/modules/drone-catalog/entities/drone-model.enums');
    const { UserRole } = await import('../src/modules/users/entities/user.enums');

    app = await NestFactory.create(AppModule, { bufferLogs: true });
    app.useLogger(app.get(StructuredLoggerService));
    app.flushLogs();
    await app.listen(0, '127.0.0.1');
    const worker = app.get(AnalysisWorkerService);
    worker.start();
    await worker.pause();
    const server = app.getHttpServer() as unknown as { address(): string | AddressInfo | null };
    const endpoint = `http://127.0.0.1:${getAddress(server.address()).port}`;
    const request = async <T>(
      method: 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT',
      path: string,
      body: Readonly<Record<string, unknown>> | undefined,
      accessToken: string | undefined,
    ): Promise<HttpResponse<T>> =>
      json(
        await fetch(`${endpoint}${path}`, {
          method,
          headers: {
            ...(accessToken === undefined ? {} : { authorization: `Bearer ${accessToken}` }),
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
            'x-correlation-id': `m5-${method.toLowerCase()}-${path.replaceAll('/', '-')}`,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    const register = async (email: string, displayName: string): Promise<AuthResponse> => {
      const password = 'M5 foundation integration password 123!';
      const registration = await request<unknown>(
        'POST',
        '/auth/register',
        { displayName, email, password },
        undefined,
      );
      assert.equal(registration.status, 201);
      const login = await request<AuthResponse>(
        'POST',
        '/auth/login',
        { email, password },
        undefined,
      );
      assert.equal(login.status, 200);

      return login.body;
    };
    const createCustomDrone = async (token: string, displayName: string): Promise<IdResponse> => {
      const response = await request<IdResponse>(
        'POST',
        '/drones',
        {
          customSpecs: {
            cruiseSpeedMps: 8,
            maxSpeedMps: 12,
            maxWindSpeedMps: 8,
            nominalFlightMinutes: 20,
            weightKg: 1.1,
          },
          displayName,
        },
        token,
      );
      assert.equal(response.status, 201);

      return response.body;
    };
    const createBattery = async (
      token: string,
      droneId: string,
      name: string,
    ): Promise<IdResponse> => {
      const response = await request<IdResponse>(
        'POST',
        `/drones/${droneId}/batteries`,
        { capacityMilliampHours: 5000, healthPercent: 95, name },
        token,
      );
      assert.equal(response.status, 201);

      return response.body;
    };

    const owner = await register('m5-owner@example.com', 'M5 owner');
    const other = await register('m5-other@example.com', 'M5 other');
    const dataSource = app.get(DataSource);
    const standardModel = await dataSource.getRepository(DroneModel).save(
      dataSource.getRepository(DroneModel).create({
        archivedAt: null,
        cruiseSpeedMps: '8.000',
        manufacturer: 'M5 verifier',
        maxSpeedMps: '12.000',
        maxWindSpeedMps: '8.000',
        modelName: 'Standard model',
        nominalFlightMinutes: '20.00',
        status: DroneModelStatus.ACTIVE,
        version: 1,
        weightKg: '1.100',
      }),
    );
    const customDrone = await createCustomDrone(owner.accessToken, 'M5 custom drone');
    const customBattery = await createBattery(
      owner.accessToken,
      customDrone.id,
      'M5 custom battery',
    );
    const standardDrone = await request<IdResponse>(
      'POST',
      '/drones',
      { displayName: 'M5 standard drone', droneModelId: standardModel.id },
      owner.accessToken,
    );
    assert.equal(standardDrone.status, 201);
    const standardBattery = await createBattery(
      owner.accessToken,
      standardDrone.body.id,
      'M5 standard battery',
    );
    const otherDrone = await createCustomDrone(other.accessToken, 'M5 other drone');
    const otherBattery = await createBattery(other.accessToken, otherDrone.id, 'M5 other battery');

    const createPlan = await request<FlightPlanResponse>(
      'POST',
      '/flight-plans',
      {
        batteryId: standardBattery.id,
        name: 'Excluded presentation name',
        scheduledAt,
        userDroneId: standardDrone.body.id,
      },
      owner.accessToken,
    );
    assert.equal(createPlan.status, 201);
    const route = await request<FlightPlanResponse>(
      'PUT',
      `/flight-plans/${createPlan.body.id}/waypoints`,
      {
        expectedRouteVersion: 0,
        waypoints: [
          {
            altitudeMeters: 30,
            hoverSeconds: 0,
            latitude: 10.762622,
            longitude: 106.660172,
            order: 0,
            speedMps: 10,
            type: 'HOME',
          },
          {
            altitudeMeters: 35,
            hoverSeconds: 5,
            latitude: 10.772622,
            longitude: 106.670172,
            order: 1,
            speedMps: 9,
            type: 'WAYPOINT',
          },
        ],
      },
      owner.accessToken,
    );
    assert.equal(route.status, 200);
    assert.equal(route.body.routeVersion, 1);

    const snapshotService = app.get(AnalysisSnapshotService);
    const ownerPrincipal = {
      role: UserRole.USER,
      sessionId: 'm5-owner-session',
      userId: owner.user.id,
    };
    const otherPrincipal = {
      role: UserRole.USER,
      sessionId: 'm5-other-session',
      userId: other.user.id,
    };
    const beforeNameChange = await snapshotService.buildForFlightPlan(
      ownerPrincipal,
      createPlan.body.id,
    );
    assert.equal(beforeNameChange.snapshot.snapshotVersion, 'mvp-v1');
    assert.equal(
      beforeNameChange.snapshot.analysisConfig.ruleVersion,
      SAFETY_RULE_SET_VERSION_MVP_SCORING,
    );
    assert.ok(beforeNameChange.snapshot.analysisConfig.ruleSetId);
    assert.ok(beforeNameChange.snapshot.analysisConfig.ruleSetHash);
    assert.equal(beforeNameChange.snapshot.route.routeVersion, 1);
    assert.equal(beforeNameChange.snapshot.route.waypoints[0]?.type, 'HOME');
    assert.equal(beforeNameChange.snapshot.calculation.segments.at(-1)?.type, 'RETURN_HOME');
    assert.equal(beforeNameChange.snapshot.drone.source, 'STANDARD_MODEL');
    assert.equal(beforeNameChange.snapshot.battery.effectiveSpecifications.healthPercent, '95.00');
    assert.doesNotMatch(
      JSON.stringify(beforeNameChange.snapshot),
      /Excluded presentation name|m5-owner@example\.com|token|password/i,
    );

    await dataSource.query('UPDATE `flight_plans` SET `name` = ? WHERE `id` = ?', [
      'A different presentation name',
      createPlan.body.id,
    ]);
    const afterNameChange = await snapshotService.buildForFlightPlan(
      ownerPrincipal,
      createPlan.body.id,
    );
    assert.equal(afterNameChange.inputHash, beforeNameChange.inputHash);
    await assert.rejects(snapshotService.buildForFlightPlan(otherPrincipal, createPlan.body.id));

    const firstAnalysis = await snapshotService.createFoundationAnalysis(
      ownerPrincipal,
      createPlan.body.id,
    );
    assert.equal(firstAnalysis.status, FlightAnalysisStatus.QUEUED);
    assert.equal(firstAnalysis.routeVersion, 1);
    assert.equal(firstAnalysis.inputHash, beforeNameChange.inputHash);
    const firstSegments = await dataSource.getRepository(AnalysisSegment).find({
      order: { segmentIndex: 'ASC' },
      where: { flightAnalysisId: firstAnalysis.id },
    });
    assert.equal(firstSegments.length, beforeNameChange.snapshot.calculation.segments.length);
    assert.equal(firstSegments.at(-1)?.type, 'RETURN_HOME');
    assert.equal(firstSegments[0]?.fromWaypointType, 'HOME');
    assert.equal(firstSegments[0]?.toWaypointType, 'WAYPOINT');

    await dataSource.getRepository(AnalysisProviderSnapshot).save(
      dataSource.getRepository(AnalysisProviderSnapshot).create({
        coverageMetadata: { coordinateCount: 2, radiusMeters: 3000 },
        dataVersion: 'dataset-2026-01',
        expiresAt: new Date('2031-05-01T11:00:00.000Z'),
        fetchedAt: new Date('2031-05-01T10:00:00.000Z'),
        flightAnalysisId: firstAnalysis.id,
        forecastAt: new Date('2031-05-01T10:30:00.000Z'),
        freshnessStatus: ProviderFreshnessStatus.FRESH,
        providerName: 'foundation-verifier',
        providerVersion: '1',
        qualityMetadata: { confidence: 0.9, flags: ['verified'] },
        requestReferenceId: 'm5-foundation-request',
        sourceVersion: 'source-1',
        validAt: new Date('2031-05-01T10:30:00.000Z'),
      }),
    );
    await dataSource.getRepository(RiskFinding).save(
      dataSource.getRepository(RiskFinding).create({
        analysisSegmentId: firstSegments[0]?.id ?? null,
        code: 'FOUNDATION_ONLY',
        flightAnalysisId: firstAnalysis.id,
        isBlocker: false,
        location: null,
        locationMetadata: { waypointOrder: 1 },
        message: 'Verifier-only foundation finding.',
        recommendation: null,
        severity: RiskFindingSeverity.INFO,
        sourceMetadata: { providerName: 'foundation-verifier', providerVersion: '1' },
      }),
    );
    const provider = await dataSource.getRepository(AnalysisProviderSnapshot).findOneByOrFail({
      flightAnalysisId: firstAnalysis.id,
    });
    assert.doesNotMatch(JSON.stringify(provider), /secret|password|token/i);
    const finding = await dataSource.getRepository(RiskFinding).findOneByOrFail({
      flightAnalysisId: firstAnalysis.id,
    });
    assert.equal(finding.severity, RiskFindingSeverity.INFO);
    assert.equal(finding.isBlocker, false);

    const changedRoute = await request<FlightPlanResponse>(
      'PUT',
      `/flight-plans/${createPlan.body.id}/waypoints`,
      {
        expectedRouteVersion: 1,
        waypoints: [
          {
            altitudeMeters: 30,
            hoverSeconds: 0,
            latitude: 10.762622,
            longitude: 106.660172,
            order: 0,
            speedMps: 10,
            type: 'HOME',
          },
          {
            altitudeMeters: 35,
            hoverSeconds: 7,
            latitude: 10.782622,
            longitude: 106.680172,
            order: 1,
            speedMps: 8,
            type: 'WAYPOINT',
          },
        ],
      },
      owner.accessToken,
    );
    assert.equal(changedRoute.status, 200);
    assert.equal(changedRoute.body.routeVersion, 2);
    const firstAnalysisReloaded = await dataSource.getRepository(FlightAnalysis).findOneByOrFail({
      id: firstAnalysis.id,
    });
    assert.deepEqual(firstAnalysisReloaded.inputSnapshot, firstAnalysis.inputSnapshot);
    assert.equal(firstAnalysisReloaded.inputHash, firstAnalysis.inputHash);
    const secondAnalysis = await snapshotService.createFoundationAnalysis(
      ownerPrincipal,
      createPlan.body.id,
    );
    assert.equal(secondAnalysis.routeVersion, 2);
    assert.notEqual(secondAnalysis.inputHash, firstAnalysis.inputHash);

    await dataSource.query('UPDATE `batteries` SET `health_percent` = ? WHERE `id` = ?', [
      '90.00',
      standardBattery.id,
    ]);
    const batteryChangedAnalysis = await snapshotService.createFoundationAnalysis(
      ownerPrincipal,
      createPlan.body.id,
    );
    assert.equal(batteryChangedAnalysis.routeVersion, 2);
    assert.notEqual(batteryChangedAnalysis.inputHash, secondAnalysis.inputHash);
    assert.equal(
      (await dataSource.getRepository(FlightAnalysis).findOneByOrFail({ id: firstAnalysis.id }))
        .inputHash,
      firstAnalysis.inputHash,
    );

    const [concurrentAnalysis, concurrentRoute] = await Promise.all([
      snapshotService.createFoundationAnalysis(ownerPrincipal, createPlan.body.id),
      request<FlightPlanResponse>(
        'PUT',
        `/flight-plans/${createPlan.body.id}/waypoints`,
        {
          expectedRouteVersion: 2,
          waypoints: [
            {
              altitudeMeters: 30,
              hoverSeconds: 0,
              latitude: 10.762622,
              longitude: 106.660172,
              order: 0,
              speedMps: 10,
              type: 'HOME',
            },
            {
              altitudeMeters: 40,
              hoverSeconds: 9,
              latitude: 10.792622,
              longitude: 106.690172,
              order: 1,
              speedMps: 7,
              type: 'WAYPOINT',
            },
          ],
        },
        owner.accessToken,
      ),
    ]);
    assert.equal(concurrentRoute.status, 200);
    assert.ok([2, 3].includes(concurrentAnalysis.routeVersion));
    assert.equal(
      concurrentAnalysis.inputSnapshot.route.routeVersion,
      concurrentAnalysis.routeVersion,
    );

    await dataSource.query('DROP TRIGGER IF EXISTS `m5_reject_analysis_segment`');
    await dataSource.query(`
      CREATE TRIGGER \`m5_reject_analysis_segment\`
      BEFORE INSERT ON \`analysis_segments\`
      FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'm5 verifier rollback'
    `);
    const analysisCountBeforeRollback = await dataSource.getRepository(FlightAnalysis).count();
    try {
      await assert.rejects(
        snapshotService.createFoundationAnalysis(ownerPrincipal, createPlan.body.id),
      );
    } finally {
      await dataSource.query('DROP TRIGGER IF EXISTS `m5_reject_analysis_segment`');
    }
    assert.equal(
      await dataSource.getRepository(FlightAnalysis).count(),
      analysisCountBeforeRollback,
    );

    const incompletePlan = await request<FlightPlanResponse>(
      'POST',
      '/flight-plans',
      {
        batteryId: customBattery.id,
        name: 'Incomplete M5 plan',
        scheduledAt,
        userDroneId: customDrone.id,
      },
      owner.accessToken,
    );
    assert.equal(incompletePlan.status, 201);
    await assert.rejects(
      snapshotService.buildForFlightPlan(ownerPrincipal, incompletePlan.body.id),
    );

    const customPlan = await request<FlightPlanResponse>(
      'POST',
      '/flight-plans',
      {
        batteryId: customBattery.id,
        name: 'Custom M5 plan',
        scheduledAt,
        userDroneId: customDrone.id,
      },
      owner.accessToken,
    );
    assert.equal(customPlan.status, 201);
    const customRoute = await request<FlightPlanResponse>(
      'PUT',
      `/flight-plans/${customPlan.body.id}/waypoints`,
      {
        expectedRouteVersion: 0,
        waypoints: [
          {
            altitudeMeters: 25,
            hoverSeconds: 0,
            latitude: 10.762622,
            longitude: 106.660172,
            order: 0,
            speedMps: 8,
            type: 'HOME',
          },
          {
            altitudeMeters: 30,
            hoverSeconds: 2,
            latitude: 10.772622,
            longitude: 106.670172,
            order: 1,
            speedMps: 7,
            type: 'WAYPOINT',
          },
        ],
      },
      owner.accessToken,
    );
    assert.equal(customRoute.status, 200);
    const customSnapshot = await snapshotService.buildForFlightPlan(
      ownerPrincipal,
      customPlan.body.id,
    );
    assert.equal(customSnapshot.snapshot.drone.source, 'USER_PROVIDED_CONFIGURATION');
    assert.equal(customSnapshot.snapshot.drone.droneModel, null);
    assert.equal(customSnapshot.snapshot.battery.effectiveSpecifications.healthPercent, '95.00');
    await dataSource.query(
      'UPDATE `batteries` SET `status` = ?, `archived_at` = CURRENT_TIMESTAMP(3) WHERE `id` = ?',
      ['ARCHIVED', customBattery.id],
    );
    await assert.rejects(snapshotService.buildForFlightPlan(ownerPrincipal, customPlan.body.id));
    await dataSource.query(
      'UPDATE `batteries` SET `status` = ?, `archived_at` = NULL WHERE `id` = ?',
      ['ACTIVE', customBattery.id],
    );
    await dataSource.query(
      'UPDATE `user_drones` SET `status` = ?, `archived_at` = CURRENT_TIMESTAMP(3) WHERE `id` = ?',
      ['ARCHIVED', customDrone.id],
    );
    await assert.rejects(snapshotService.buildForFlightPlan(ownerPrincipal, customPlan.body.id));
    await dataSource.query(
      'UPDATE `user_drones` SET `status` = ?, `archived_at` = NULL WHERE `id` = ?',
      ['ACTIVE', customDrone.id],
    );

    const queuePlan = await request<FlightPlanResponse>(
      'POST',
      '/flight-plans',
      {
        batteryId: standardBattery.id,
        name: 'Queue lifecycle M5 plan',
        scheduledAt,
        userDroneId: standardDrone.body.id,
      },
      owner.accessToken,
    );
    assert.equal(queuePlan.status, 201);
    const queuePlanRoute = await request<FlightPlanResponse>(
      'PUT',
      `/flight-plans/${queuePlan.body.id}/waypoints`,
      {
        expectedRouteVersion: 0,
        waypoints: [
          {
            altitudeMeters: 30,
            hoverSeconds: 0,
            latitude: 10.762622,
            longitude: 106.660172,
            order: 0,
            speedMps: 10,
            type: 'HOME',
          },
          {
            altitudeMeters: 35,
            hoverSeconds: 5,
            latitude: 10.772622,
            longitude: 106.670172,
            order: 1,
            speedMps: 9,
            type: 'WAYPOINT',
          },
        ],
      },
      owner.accessToken,
    );
    assert.equal(queuePlanRoute.status, 200);
    assert.equal(queuePlanRoute.body.routeVersion, 1);

    const forbiddenSubmission = await request<ApiErrorResponse>(
      'POST',
      `/flight-plans/${queuePlan.body.id}/analyses`,
      {},
      other.accessToken,
    );
    assert.equal(forbiddenSubmission.status, 404);
    assert.equal(forbiddenSubmission.body.error.code, 'FLIGHT_PLAN_NOT_FOUND');
    const outdatedSubmission = await request<ApiErrorResponse>(
      'POST',
      `/flight-plans/${queuePlan.body.id}/analyses`,
      { expectedRouteVersion: 0 },
      owner.accessToken,
    );
    assert.equal(outdatedSubmission.status, 409);
    assert.equal(outdatedSubmission.body.error.code, 'ANALYSIS_INPUT_OUTDATED');

    const [firstSubmission, duplicateSubmission] = await Promise.all([
      request<AnalysisSubmissionResponse>(
        'POST',
        `/flight-plans/${queuePlan.body.id}/analyses`,
        { expectedRouteVersion: 1 },
        owner.accessToken,
      ),
      request<AnalysisSubmissionResponse>(
        'POST',
        `/flight-plans/${queuePlan.body.id}/analyses`,
        { expectedRouteVersion: 1 },
        owner.accessToken,
      ),
    ]);
    assert.equal(firstSubmission.status, 202);
    assert.equal(duplicateSubmission.status, 202);
    assert.equal(firstSubmission.body.id, duplicateSubmission.body.id);
    assert.equal(firstSubmission.body.status, FlightAnalysisStatus.QUEUED);
    assert.equal(firstSubmission.body.progressStage, AnalysisProgressStage.QUEUED);
    assert.equal(firstSubmission.body.progressPercent, 0);
    assert.doesNotMatch(
      JSON.stringify(firstSubmission.body),
      /snapshot|ownerId|jobId|password|token/i,
    );
    assert.equal(
      await dataSource.getRepository(FlightAnalysis).count({
        where: { flightPlanId: queuePlan.body.id },
      }),
      1,
    );
    const queuedAnalysis = await dataSource.getRepository(FlightAnalysis).findOneByOrFail({
      id: firstSubmission.body.id,
    });
    const analysisRead = await request<Readonly<Record<string, unknown>>>(
      'GET',
      `/analyses/${queuedAnalysis.id}`,
      undefined,
      owner.accessToken,
    );
    assert.equal(analysisRead.status, 200);
    assert.equal(analysisRead.body['analysisId'], queuedAnalysis.id);
    assert.doesNotMatch(
      JSON.stringify(analysisRead.body),
      /inputSnapshot|ownerId|jobId|password|token/i,
    );
    const crossOwnerRead = await request<ApiErrorResponse>(
      'GET',
      `/analyses/${queuedAnalysis.id}`,
      undefined,
      other.accessToken,
    );
    assert.equal(crossOwnerRead.status, 404);
    const streamController = new AbortController();
    const streamResponse = await fetch(`${endpoint}/analyses/${queuedAnalysis.id}/events`, {
      headers: { authorization: `Bearer ${owner.accessToken}` },
      signal: streamController.signal,
    });
    assert.equal(streamResponse.status, 200);
    assert.match(streamResponse.headers.get('content-type') ?? '', /text\/event-stream/i);
    const streamReader = streamResponse.body?.getReader();
    if (streamReader === undefined) throw new Error('Expected analysis SSE response body');
    const decoder = new TextDecoder();
    let initialEvent = '';
    for (
      let index = 0;
      index < 3 && !initialEvent.includes('event: analysis.snapshot');
      index += 1
    ) {
      const initialChunk = await streamReader.read();
      initialEvent += decoder.decode(initialChunk.value);
    }
    assert.match(initialEvent, /event: analysis\.snapshot/);
    assert.match(initialEvent, new RegExp(`analysisId.*${queuedAnalysis.id}`));
    assert.doesNotMatch(initialEvent, /inputSnapshot|ownerId|jobId|password|token/i);
    streamController.abort();
    assert.equal(queuedAnalysis.status, FlightAnalysisStatus.QUEUED);
    assert.ok(queuedAnalysis.jobId?.startsWith('analysis-'));
    if (queuedAnalysis.jobId === null) throw new Error('Expected a deterministic analysis job ID');
    const queuedJob = await app.get(AnalysisQueueService).getQueue().getJob(queuedAnalysis.jobId);
    assert.ok(queuedJob !== undefined);
    assert.equal(queuedJob?.data.analysisId, queuedAnalysis.id);
    assert.equal(queuedJob?.data.inputHash, queuedAnalysis.inputHash);
    assert.doesNotMatch(JSON.stringify(queuedJob?.data), /inputSnapshot|password|token/i);
    assert.equal(
      (await dataSource.getRepository(FlightPlan).findOneByOrFail({ id: queuePlan.body.id }))
        .status,
      FlightPlanStatus.ANALYZING,
    );

    const staleRoute = await request<FlightPlanResponse>(
      'PUT',
      `/flight-plans/${queuePlan.body.id}/waypoints`,
      {
        expectedRouteVersion: 1,
        waypoints: [
          {
            altitudeMeters: 30,
            hoverSeconds: 0,
            latitude: 10.762622,
            longitude: 106.660172,
            order: 0,
            speedMps: 10,
            type: 'HOME',
          },
          {
            altitudeMeters: 40,
            hoverSeconds: 8,
            latitude: 10.782622,
            longitude: 106.680172,
            order: 1,
            speedMps: 8,
            type: 'WAYPOINT',
          },
        ],
      },
      owner.accessToken,
    );
    assert.equal(staleRoute.status, 200);
    assert.equal(staleRoute.body.routeVersion, 2);
    assert.equal(
      (await dataSource.getRepository(FlightPlan).findOneByOrFail({ id: queuePlan.body.id }))
        .status,
      FlightPlanStatus.DRAFT,
    );

    worker.resume();
    const staleCompleted = await waitFor(async () => {
      const analysis = await dataSource.getRepository(FlightAnalysis).findOneBy({
        id: queuedAnalysis.id,
      });
      return analysis?.status === FlightAnalysisStatus.COMPLETED ? analysis : undefined;
    }, 'the stale analysis job to complete');
    assert.equal(staleCompleted.progressPercent, 100);
    assert.equal(staleCompleted.progressStage, AnalysisProgressStage.COMPLETED);
    const staleWeather = await dataSource.getRepository(AnalysisWeatherSnapshot).find({
      order: { targetAt: 'ASC' },
      where: { flightAnalysisId: queuedAnalysis.id },
    });
    assert.equal(staleWeather.length, 2);
    assert.ok(staleWeather.every((sample) => sample.targetAt >= new Date(scheduledAt)));
    assert.ok(staleWeather.every((sample) => sample.forecastAt instanceof Date));
    assert.ok(
      staleWeather.every(
        (sample) =>
          sample.fetchedAt !== null &&
          sample.expiresAt !== null &&
          sample.fetchedAt <= sample.expiresAt,
      ),
    );
    assert.ok(
      staleWeather.every((sample) => !/secret|token|password/i.test(JSON.stringify(sample))),
    );
    const staleWeatherSummary = await dataSource
      .getRepository(AnalysisProviderSnapshot)
      .findOneByOrFail({
        flightAnalysisId: queuedAnalysis.id,
        providerType: AnalysisProviderType.WEATHER,
      });
    assert.ok(staleWeatherSummary.coverageMetadata !== null);
    assert.equal(staleWeatherSummary.coverageMetadata.sampleCount, staleWeather.length);
    assert.equal(
      (staleWeatherSummary.coverageMetadata.cacheHitCount ?? 0) +
        (staleWeatherSummary.coverageMetadata.cacheMissCount ?? 0),
      staleWeather.length,
    );
    assert.equal(
      (await dataSource.getRepository(FlightPlan).findOneByOrFail({ id: queuePlan.body.id }))
        .status,
      FlightPlanStatus.DRAFT,
    );

    const successfulPlan = await request<FlightPlanResponse>(
      'POST',
      '/flight-plans',
      {
        batteryId: standardBattery.id,
        name: 'Queue completion M5 plan',
        reservePercent: 30,
        scheduledAt,
        userDroneId: standardDrone.body.id,
      },
      owner.accessToken,
    );
    assert.equal(successfulPlan.status, 201);
    assert.equal(successfulPlan.body.reservePercent, '30.00');
    assert.equal(
      (await dataSource.getRepository(FlightPlan).findOneByOrFail({ id: successfulPlan.body.id }))
        .reservePercent,
      '30.00',
    );
    const successfulRoute = await request<FlightPlanResponse>(
      'PUT',
      `/flight-plans/${successfulPlan.body.id}/waypoints`,
      {
        expectedRouteVersion: 0,
        waypoints: [
          {
            altitudeMeters: 30,
            hoverSeconds: 0,
            latitude: 10.762622,
            longitude: 106.660172,
            order: 0,
            speedMps: 10,
            type: 'HOME',
          },
          {
            altitudeMeters: 32,
            hoverSeconds: 3,
            latitude: 10.769622,
            longitude: 106.667172,
            order: 1,
            speedMps: 9,
            type: 'WAYPOINT',
          },
        ],
      },
      owner.accessToken,
    );
    assert.equal(successfulRoute.status, 200);
    const successfulSubmission = await request<AnalysisSubmissionResponse>(
      'POST',
      `/flight-plans/${successfulPlan.body.id}/analyses`,
      { expectedRouteVersion: 1 },
      owner.accessToken,
    );
    assert.equal(successfulSubmission.status, 202);
    const successfulSource = await snapshotService.buildForFlightPlan(
      ownerPrincipal,
      successfulPlan.body.id,
    );
    const successfulStored = await dataSource.getRepository(FlightAnalysis).findOneByOrFail({
      id: successfulSubmission.body.id,
    });
    assert.equal(successfulSource.snapshot.route.reservePercent, 30);
    assert.equal(successfulStored.inputSnapshot.route.reservePercent, 30);
    assert.equal(successfulSource.inputHash, successfulStored.inputHash);
    const successfulSnapshotDifference = firstJsonDifference(
      successfulSource.snapshot,
      successfulStored.inputSnapshot,
    );
    if (successfulSnapshotDifference !== undefined) {
      throw new Error(`Stored analysis snapshot changed at ${successfulSnapshotDifference}`);
    }
    const successfulAnalysis = await waitFor(async () => {
      const analysis = await dataSource.getRepository(FlightAnalysis).findOneBy({
        id: successfulSubmission.body.id,
      });
      return analysis?.status === FlightAnalysisStatus.COMPLETED ? analysis : undefined;
    }, 'the current analysis job to complete');
    assert.equal(successfulAnalysis.executionCapabilities?.routeCalculation, 'AVAILABLE');
    assert.equal(successfulAnalysis.executionCapabilities?.weather, 'AVAILABLE');
    assert.equal(successfulAnalysis.executionCapabilities?.batteryPrediction, 'AVAILABLE');
    const successfulWeather = await dataSource.getRepository(AnalysisWeatherSnapshot).find({
      where: { flightAnalysisId: successfulAnalysis.id },
    });
    assert.ok(successfulWeather.some((sample) => sample.cacheHit));
    const batteryResponse = await request<BatteryAnalysisResponse>(
      'GET',
      `/analyses/${successfulAnalysis.id}/battery`,
      undefined,
      owner.accessToken,
    );
    assert.equal(batteryResponse.status, 200);
    const batteryTimeline = batteryResponse.body.timeline;
    assert.ok(batteryTimeline.some((point) => point.eventType === 'MISSION_START'));
    assert.ok(batteryTimeline.some((point) => point.eventType === 'WAYPOINT_ARRIVAL'));
    assert.ok(batteryTimeline.some((point) => point.eventType === 'RETURN_HOME_COMPLETE'));
    assert.ok(batteryTimeline.some((point) => point.eventType === 'MISSION_COMPLETE'));
    assert.deepEqual(
      batteryTimeline.map((point) => point.eventOrder),
      batteryTimeline.map((point) => point.eventOrder).toSorted((left, right) => left - right),
    );
    assert.equal(batteryTimeline[0]?.expectedRemainingFraction, 1);
    assert.equal(batteryTimeline[0]?.expectedRemainingPercent, 100);
    assert.ok(
      batteryTimeline.some(
        (point) => point.eventType === 'WAYPOINT_ARRIVAL' && point.waypointOrder === 1,
      ),
    );
    const returnHomePoint = batteryTimeline.find(
      (point) => point.eventType === 'RETURN_HOME_COMPLETE',
    );
    const missionCompletePoint = batteryTimeline.find(
      (point) => point.eventType === 'MISSION_COMPLETE',
    );
    assert.ok(returnHomePoint !== undefined);
    assert.equal(
      returnHomePoint.expectedRemainingFraction,
      missionCompletePoint?.expectedRemainingFraction,
    );
    assert.ok(
      batteryTimeline.every(
        (point, index) =>
          index === 0 ||
          point.expectedRemainingFraction <=
            (batteryTimeline[index - 1]?.expectedRemainingFraction ?? Number.POSITIVE_INFINITY),
      ),
    );
    const batteryEstimate = batteryResponse.body.estimate;
    if (typeof batteryEstimate !== 'object' || batteryEstimate === null) {
      throw new Error('Expected persisted battery estimate');
    }
    const reserve = (batteryEstimate as Readonly<Record<string, unknown>>).reserve;
    if (typeof reserve !== 'object' || reserve === null) throw new Error('Expected reserve result');
    assert.equal(Number((reserve as Readonly<Record<string, unknown>>).percent), 30);
    assert.equal(Number((reserve as Readonly<Record<string, unknown>>).thresholdPercent), 30);
    assert.ok(
      batteryTimeline.every(
        (point) =>
          Number.isFinite(point.expectedReserveMarginPercent) &&
          Number.isFinite(point.upperReserveMarginPercent),
      ),
    );
    assert.equal(batteryEstimate.formulaVersion, 'battery-formula-mvp-v1');
    assert.ok(batteryEstimate.confidence.score !== null);
    assert.ok(['HIGH', 'MEDIUM', 'LOW'].includes(batteryEstimate.confidence.level));
    assert.ok(Object.keys(batteryEstimate.factorBreakdown).length >= 4);
    const crossOwnerBattery = await request<ApiErrorResponse>(
      'GET',
      `/analyses/${successfulAnalysis.id}/battery`,
      undefined,
      other.accessToken,
    );
    assert.equal(crossOwnerBattery.status, 404);
    const estimateRows = asRows(
      await dataSource.query(
        'SELECT COUNT(*) AS `count` FROM `analysis_battery_estimates` WHERE `flight_analysis_id` = ?',
        [successfulAnalysis.id],
      ),
    );
    assert.equal(Number(estimateRows[0]?.['count']), 1);
    const timelineRows = asRows(
      await dataSource.query(
        'SELECT COUNT(*) AS `count`, COUNT(DISTINCT `timeline_key`) AS `unique_count` FROM `analysis_battery_timeline_points` WHERE `flight_analysis_id` = ?',
        [successfulAnalysis.id],
      ),
    );
    const timelineCount = Number(timelineRows[0]?.['count']);
    assert.ok(timelineCount >= 4);
    assert.equal(Number(timelineRows[0]?.['unique_count']), timelineCount);

    const batteryEstimator = app.get(BatteryEstimationService);
    const batteryPersistence = app.get(BatteryAnalysisPersistenceService);
    const idempotentEstimate = batteryEstimator.estimate({
      analysisId: successfulAnalysis.id,
      inputSnapshot: successfulAnalysis.inputSnapshot,
      payload: null,
      weather: null,
    });
    assert.ok(idempotentEstimate.confidence.reasons.includes('WEATHER_UNAVAILABLE'));
    assert.ok(idempotentEstimate.confidence.reasons.includes('PAYLOAD_UNAVAILABLE'));

    const lowHealthSnapshot = {
      ...successfulAnalysis.inputSnapshot,
      battery: {
        ...successfulAnalysis.inputSnapshot.battery,
        effectiveSpecifications: {
          ...successfulAnalysis.inputSnapshot.battery.effectiveSpecifications,
          healthPercent: '5.00',
        },
        healthPercent: 5,
      },
    };
    const lowHealthEstimate = batteryEstimator.estimate({
      analysisId: successfulAnalysis.id,
      inputSnapshot: lowHealthSnapshot,
      payload: null,
      weather: null,
    });
    assert.ok(
      lowHealthEstimate.blockers.some(
        (blocker) => blocker.code === 'BATTERY_UPPER_CONSUMPTION_EXCEEDS_CAPACITY',
      ),
    );
    assert.ok((lowHealthEstimate.timeline.at(-1)?.upperRemainingFraction ?? 0) < 0);

    const strongWindEstimate = batteryEstimator.estimate({
      analysisId: successfulAnalysis.id,
      inputSnapshot: successfulAnalysis.inputSnapshot,
      payload: null,
      weather: {
        confidenceScore: 100,
        coverageStatus: 'COMPLETE',
        freshnessStatus: 'FRESH',
        samples: [
          {
            durationSeconds: successfulAnalysis.inputSnapshot.calculation.kpis.totalMissionSeconds,
            gustMetersPerSecond: 20,
            segmentIndex: 0,
            sustainedWindMetersPerSecond: 15,
            temperatureCelsius: 20,
          },
        ],
        sourceAnalysisId: successfulAnalysis.id,
      },
    });
    assert.ok(strongWindEstimate.factors.wind.expectedMultiplier > 1);
    assert.ok(
      (strongWindEstimate.scenarios?.upper.consumptionFraction ?? 0) >
        (idempotentEstimate.scenarios?.upper.consumptionFraction ?? 0),
    );

    const highClimbSnapshot = {
      ...successfulAnalysis.inputSnapshot,
      calculation: {
        ...successfulAnalysis.inputSnapshot.calculation,
        segments: successfulAnalysis.inputSnapshot.calculation.segments.map((segment, index) =>
          index === 0 ? { ...segment, to: { ...segment.to, altitudeMeters: 5_000 } } : segment,
        ),
      },
    };
    const highClimbEstimate = batteryEstimator.estimate({
      analysisId: successfulAnalysis.id,
      inputSnapshot: highClimbSnapshot,
      payload: null,
      weather: null,
    });
    assert.ok(
      highClimbEstimate.factors.climb.expectedMultiplier >
        idempotentEstimate.factors.climb.expectedMultiplier,
    );

    const missionSeconds = successfulAnalysis.inputSnapshot.calculation.kpis.totalMissionSeconds;
    const healthFraction = successfulAnalysis.inputSnapshot.battery.healthPercent / 100;
    const upperMultiplier = idempotentEstimate.scenarios?.upper.combinedMultiplier;
    if (upperMultiplier === undefined) throw new Error('Expected upper battery multiplier');
    const snapshotForUpperConsumption = (targetConsumption: number) => {
      const nominalMinutes =
        (missionSeconds * upperMultiplier) / (targetConsumption * 60 * healthFraction);
      return {
        ...successfulAnalysis.inputSnapshot,
        battery: {
          ...successfulAnalysis.inputSnapshot.battery,
          effectiveSpecifications: {
            ...successfulAnalysis.inputSnapshot.battery.effectiveSpecifications,
            flightTimeBasis: {
              ...successfulAnalysis.inputSnapshot.battery.effectiveSpecifications.flightTimeBasis,
              nominalMinutes: String(nominalMinutes),
            },
          },
        },
        route: { ...successfulAnalysis.inputSnapshot.route, reservePercent: 20 },
      };
    };
    const exactReserveEstimate = batteryEstimator.estimate({
      analysisId: successfulAnalysis.id,
      inputSnapshot: snapshotForUpperConsumption(0.8),
      payload: null,
      weather: null,
    });
    assert.ok(
      Math.abs((exactReserveEstimate.scenarios?.upper.consumptionFraction ?? 0) - 0.8) < 1e-9,
    );
    assert.equal(exactReserveEstimate.reserve.upperPasses, true);
    assert.ok(
      !exactReserveEstimate.blockers.some(
        (blocker) => blocker.code === 'BATTERY_RETURN_RESERVE_NOT_MET',
      ),
    );
    const reserveOnlyEstimate = batteryEstimator.estimate({
      analysisId: successfulAnalysis.id,
      inputSnapshot: snapshotForUpperConsumption(0.81),
      payload: null,
      weather: null,
    });
    assert.ok((reserveOnlyEstimate.scenarios?.upper.consumptionFraction ?? 1) < 1);
    assert.equal(reserveOnlyEstimate.reserve.upperPasses, false);
    assert.ok(
      reserveOnlyEstimate.blockers.some(
        (blocker) => blocker.code === 'BATTERY_RETURN_RESERVE_NOT_MET',
      ),
    );
    assert.ok(
      !reserveOnlyEstimate.blockers.some(
        (blocker) => blocker.code === 'BATTERY_UPPER_CONSUMPTION_EXCEEDS_CAPACITY',
      ),
    );

    const highConfidenceDangerousEstimate = batteryEstimator.estimate({
      analysisId: successfulAnalysis.id,
      inputSnapshot: lowHealthSnapshot,
      payload: { massGrams: 0, referencePayloadGrams: 1_000 },
      weather: {
        confidenceScore: 100,
        coverageStatus: 'COMPLETE',
        freshnessStatus: 'FRESH',
        samples: [
          {
            durationSeconds: missionSeconds,
            gustMetersPerSecond: 2,
            segmentIndex: 0,
            sustainedWindMetersPerSecond: 2,
            temperatureCelsius: 20,
          },
        ],
        sourceAnalysisId: successfulAnalysis.id,
      },
    });
    assert.equal(highConfidenceDangerousEstimate.confidence.level, 'HIGH');
    assert.ok(highConfidenceDangerousEstimate.blockers.length > 0);
    const lowConfidenceEstimate = batteryEstimator.estimate({
      analysisId: successfulAnalysis.id,
      inputSnapshot: {
        ...successfulAnalysis.inputSnapshot,
        battery: {
          ...successfulAnalysis.inputSnapshot.battery,
          nominalCapacityMilliampHours: null,
        },
      },
      payload: null,
      weather: {
        confidenceScore: 0,
        coverageStatus: 'PARTIAL',
        freshnessStatus: 'STALE',
        samples: [
          {
            durationSeconds: missionSeconds,
            gustMetersPerSecond: null,
            segmentIndex: 0,
            sustainedWindMetersPerSecond: null,
            temperatureCelsius: null,
          },
        ],
        sourceAnalysisId: successfulAnalysis.id,
      },
    });
    assert.equal(lowConfidenceEstimate.confidence.level, 'LOW');
    assert.ok(lowConfidenceEstimate.confidence.reasons.includes('WEATHER_STALE'));
    assert.ok(lowConfidenceEstimate.confidence.reasons.includes('NOMINAL_CAPACITY_UNAVAILABLE'));

    await batteryPersistence.persist(successfulAnalysis.id, idempotentEstimate);
    await batteryPersistence.persist(successfulAnalysis.id, idempotentEstimate);
    const idempotentEstimateRows = asRows(
      await dataSource.query(
        'SELECT COUNT(*) AS `count` FROM `analysis_battery_estimates` WHERE `flight_analysis_id` = ?',
        [successfulAnalysis.id],
      ),
    );
    const idempotentTimelineRows = asRows(
      await dataSource.query(
        'SELECT COUNT(*) AS `count` FROM `analysis_battery_timeline_points` WHERE `flight_analysis_id` = ?',
        [successfulAnalysis.id],
      ),
    );
    assert.equal(Number(idempotentEstimateRows[0]?.['count']), 1);
    assert.equal(Number(idempotentTimelineRows[0]?.['count']), timelineCount);

    const historicalBatteryResponse = JSON.stringify(batteryResponse.body);
    const batteryUpdate = await request<unknown>(
      'PATCH',
      `/batteries/${standardBattery.id}`,
      { healthPercent: 90 },
      owner.accessToken,
    );
    assert.equal(batteryUpdate.status, 200);
    const unchangedBatteryResponse = await request<BatteryAnalysisResponse>(
      'GET',
      `/analyses/${successfulAnalysis.id}/battery`,
      undefined,
      owner.accessToken,
    );
    assert.equal(unchangedBatteryResponse.status, 200);
    assert.equal(JSON.stringify(unchangedBatteryResponse.body), historicalBatteryResponse);

    const rollbackInputSnapshot = {
      ...firstAnalysis.inputSnapshot,
      battery: {
        ...firstAnalysis.inputSnapshot.battery,
        healthPercent: 1,
      },
    };
    const rollbackEstimate = batteryEstimator.estimate({
      analysisId: firstAnalysis.id,
      inputSnapshot: rollbackInputSnapshot,
      payload: null,
      weather: null,
    });
    assert.ok(rollbackEstimate.blockers.length > 0);
    await dataSource.query('DROP TRIGGER IF EXISTS `m9_reject_battery_finding`');
    await dataSource.query(`
      CREATE TRIGGER \`m9_reject_battery_finding\`
      BEFORE INSERT ON \`risk_findings\`
      FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'm9 verifier rollback'
    `);
    try {
      await assert.rejects(batteryPersistence.persist(firstAnalysis.id, rollbackEstimate));
    } finally {
      await dataSource.query('DROP TRIGGER IF EXISTS `m9_reject_battery_finding`');
    }
    const rolledBackEstimateRows = asRows(
      await dataSource.query(
        'SELECT COUNT(*) AS `count` FROM `analysis_battery_estimates` WHERE `flight_analysis_id` = ?',
        [firstAnalysis.id],
      ),
    );
    const rolledBackTimelineRows = asRows(
      await dataSource.query(
        'SELECT COUNT(*) AS `count` FROM `analysis_battery_timeline_points` WHERE `flight_analysis_id` = ?',
        [firstAnalysis.id],
      ),
    );
    assert.equal(Number(rolledBackEstimateRows[0]?.['count']), 0);
    assert.equal(Number(rolledBackTimelineRows[0]?.['count']), 0);
    assert.equal(
      (await dataSource.getRepository(FlightPlan).findOneByOrFail({ id: successfulPlan.body.id }))
        .status,
      FlightPlanStatus.ANALYZED,
    );

    await worker.pause();
    const failingPlan = await request<FlightPlanResponse>(
      'POST',
      '/flight-plans',
      {
        batteryId: standardBattery.id,
        name: 'Queue failed M5 plan',
        scheduledAt,
        userDroneId: standardDrone.body.id,
      },
      owner.accessToken,
    );
    assert.equal(failingPlan.status, 201);
    const failingRoute = await request<FlightPlanResponse>(
      'PUT',
      `/flight-plans/${failingPlan.body.id}/waypoints`,
      {
        expectedRouteVersion: 0,
        waypoints: [
          {
            altitudeMeters: 30,
            hoverSeconds: 0,
            latitude: 10.762622,
            longitude: 106.660172,
            order: 0,
            speedMps: 10,
            type: 'HOME',
          },
          {
            altitudeMeters: 38,
            hoverSeconds: 4,
            latitude: 10.774622,
            longitude: 106.672172,
            order: 1,
            speedMps: 8,
            type: 'WAYPOINT',
          },
        ],
      },
      owner.accessToken,
    );
    assert.equal(failingRoute.status, 200);
    const failingSubmission = await request<AnalysisSubmissionResponse>(
      'POST',
      `/flight-plans/${failingPlan.body.id}/analyses`,
      { expectedRouteVersion: 1 },
      owner.accessToken,
    );
    assert.equal(failingSubmission.status, 202);
    await dataSource.getRepository(AnalysisSegment).delete({
      flightAnalysisId: failingSubmission.body.id,
    });
    worker.resume();
    const failedAnalysis = await waitFor(async () => {
      const analysis = await dataSource.getRepository(FlightAnalysis).findOneBy({
        id: failingSubmission.body.id,
      });
      return analysis?.status === FlightAnalysisStatus.FAILED ? analysis : undefined;
    }, 'the invalid analysis job to fail');
    assert.equal(failedAnalysis.failureCode, 'ANALYSIS_JOB_INVALID');
    assert.equal(failedAnalysis.progressStage, AnalysisProgressStage.FAILED);
    assert.equal(
      (await dataSource.getRepository(FlightPlan).findOneByOrFail({ id: failingPlan.body.id }))
        .status,
      FlightPlanStatus.ANALYSIS_FAILED,
    );

    for (const analysisId of [
      queuedAnalysis.id,
      successfulSubmission.body.id,
      failingSubmission.body.id,
    ]) {
      const analysis = await dataSource
        .getRepository(FlightAnalysis)
        .findOneByOrFail({ id: analysisId });
      const job =
        analysis.jobId === null
          ? undefined
          : await app.get(AnalysisQueueService).getQueue().getJob(analysis.jobId);
      await job?.remove();
    }

    const unavailablePlan = await request<FlightPlanResponse>(
      'POST',
      '/flight-plans',
      {
        batteryId: standardBattery.id,
        name: 'Queue unavailable M5 plan',
        scheduledAt,
        userDroneId: standardDrone.body.id,
      },
      owner.accessToken,
    );
    assert.equal(unavailablePlan.status, 201);
    const unavailableRoute = await request<FlightPlanResponse>(
      'PUT',
      `/flight-plans/${unavailablePlan.body.id}/waypoints`,
      {
        expectedRouteVersion: 0,
        waypoints: [
          {
            altitudeMeters: 30,
            hoverSeconds: 0,
            latitude: 10.762622,
            longitude: 106.660172,
            order: 0,
            speedMps: 10,
            type: 'HOME',
          },
          {
            altitudeMeters: 33,
            hoverSeconds: 2,
            latitude: 10.770622,
            longitude: 106.668172,
            order: 1,
            speedMps: 9,
            type: 'WAYPOINT',
          },
        ],
      },
      owner.accessToken,
    );
    assert.equal(unavailableRoute.status, 200);
    await app.get(AnalysisQueueService).onModuleDestroy();
    const unavailableSubmission = await request<ApiErrorResponse>(
      'POST',
      `/flight-plans/${unavailablePlan.body.id}/analyses`,
      { expectedRouteVersion: 1 },
      owner.accessToken,
    );
    assert.equal(unavailableSubmission.status, 503);
    assert.equal(unavailableSubmission.body.error.code, 'ANALYSIS_QUEUE_UNAVAILABLE');
    const unavailableAnalysis = await dataSource.getRepository(FlightAnalysis).findOneByOrFail({
      flightPlanId: unavailablePlan.body.id,
    });
    assert.equal(unavailableAnalysis.status, FlightAnalysisStatus.FAILED);
    assert.equal(unavailableAnalysis.failureCode, 'ANALYSIS_ENQUEUE_FAILED');
    assert.equal(
      (await dataSource.getRepository(FlightPlan).findOneByOrFail({ id: unavailablePlan.body.id }))
        .status,
      FlightPlanStatus.ANALYSIS_FAILED,
    );

    const archivedPlan = await request<FlightPlanResponse>(
      'DELETE',
      `/flight-plans/${createPlan.body.id}`,
      undefined,
      owner.accessToken,
    );
    assert.equal(archivedPlan.status, 200);
    await assert.rejects(snapshotService.buildForFlightPlan(ownerPrincipal, createPlan.body.id));

    const otherPlan = await request<FlightPlanResponse>(
      'POST',
      '/flight-plans',
      {
        batteryId: otherBattery.id,
        name: 'Other M5 plan',
        scheduledAt,
        userDroneId: otherDrone.id,
      },
      other.accessToken,
    );
    assert.equal(otherPlan.status, 201);
  } finally {
    if (app !== undefined) await app.close();
    if (weatherFixture !== undefined) {
      await new Promise<void>((resolve, reject) =>
        weatherFixture?.close((error) => (error === undefined ? resolve() : reject(error))),
      );
    }
    if (migration?.isInitialized) await migration.destroy();
    if (redis !== undefined) {
      await deleteRedisPrefix(redis, rateLimitKeyPrefix);
      await deleteRedisPrefix(redis, securityRateLimitKeyPrefix);
      await deleteRedisPrefix(redis, queuePrefix);
      await redis.quit();
    }
    if (databaseCreated) await administrator.query(`DROP DATABASE \`${database}\``);
    await administrator.end();
    if (originalDatabase === undefined) delete process.env.DB_DATABASE;
    else process.env.DB_DATABASE = originalDatabase;
    if (originalAccessSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = originalAccessSecret;
    if (originalRateLimitKeyPrefix === undefined) delete process.env.AUTH_RATE_LIMIT_KEY_PREFIX;
    else process.env.AUTH_RATE_LIMIT_KEY_PREFIX = originalRateLimitKeyPrefix;
    if (originalSecurityRateLimitKeyPrefix === undefined)
      delete process.env.SECURITY_RATE_LIMIT_KEY_PREFIX;
    else process.env.SECURITY_RATE_LIMIT_KEY_PREFIX = originalSecurityRateLimitKeyPrefix;
    if (originalQueuePrefix === undefined) delete process.env.ANALYSIS_QUEUE_PREFIX;
    else process.env.ANALYSIS_QUEUE_PREFIX = originalQueuePrefix;
    if (originalWorkerEnabled === undefined) delete process.env.ANALYSIS_WORKER_ENABLED;
    else process.env.ANALYSIS_WORKER_ENABLED = originalWorkerEnabled;
    if (originalWeatherApiBaseUrl === undefined) delete process.env.WEATHER_API_BASE_URL;
    else process.env.WEATHER_API_BASE_URL = originalWeatherApiBaseUrl;
  }
}

void run()
  .then(() => process.stdout.write('M5 analysis foundation and queue verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
