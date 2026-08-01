import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';

import { NestFactory } from '@nestjs/core';
import { config as loadEnvironmentFile } from 'dotenv';
import Redis from 'ioredis';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';

type ApiError = Readonly<{
  error: Readonly<{ code: string; correlationId: string }>;
  path: string;
  success: false;
}>;

type AuthResponse = Readonly<{
  accessToken: string;
  user: Readonly<{ id: string }>;
}>;

type DroneResponse = Readonly<{ id: string }>;
type BatteryResponse = Readonly<{ id: string }>;

type WaypointResponse = Readonly<{
  id: string;
  latitude: number;
  longitude: number;
  order: number;
  type: string;
}>;

type FlightPlanResponse = Readonly<{
  archived: boolean;
  batteryId: string;
  batteryName: string;
  id: string;
  name: string;
  routeComplete: boolean;
  routeVersion: number;
  status: string;
  userDroneId: string;
  userDroneName: string;
  waypoints: readonly WaypointResponse[];
}>;

type FlightPlanListResponse = Readonly<{
  items: readonly Omit<FlightPlanResponse, 'waypoints'>[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}>;

type LatestAnalysesResponse = Readonly<{
  currentCompleted: Readonly<Record<string, unknown>> | null;
  latestAttempt: Readonly<Record<string, unknown>> | null;
  latestCompleted: Readonly<Record<string, unknown>> | null;
}>;

type RouteCalculationResponse = Readonly<{
  calculationVersion: string;
  kpis: Readonly<{
    returnTravelSeconds: number;
    totalDistanceMeters: number;
    totalMissionSeconds: number;
  }>;
  routeVersion: number;
  segments: readonly Readonly<{ type: string }>[];
}>;

type HttpResponse<T> = Readonly<{ body: T; status: number }>;

const accessSecret = 'm34-integration-jwt-access-secret-at-least-32-characters';
const scheduledAt = '2030-01-01T10:00:00.000Z';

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

function assertError(
  response: HttpResponse<ApiError>,
  status: number,
  code: string,
  path: string,
): void {
  assert.equal(response.status, status);
  assert.equal(response.body.success, false);
  assert.equal(response.body.error.code, code);
  assert.equal(response.body.path, path);
  assert.notEqual(response.body.error.correlationId, '');
}

function isFlightPlanResponse(
  response: HttpResponse<FlightPlanResponse | ApiError>,
): response is HttpResponse<FlightPlanResponse> {
  return response.status === 200 && 'routeVersion' in response.body;
}

function isRouteVersionConflict(
  response: HttpResponse<FlightPlanResponse | ApiError>,
): response is HttpResponse<ApiError> {
  return (
    response.status === 409 &&
    'success' in response.body &&
    response.body.success === false &&
    response.body.error.code === 'ROUTE_VERSION_CONFLICT'
  );
}

async function run(): Promise<void> {
  const database = `skyroute_m34_${process.pid}_${Date.now()}`;
  assert.match(database, /^skyroute_m34_\d+_\d+$/);
  const originalDatabase = process.env.DB_DATABASE;
  const originalAccessSecret = process.env.JWT_ACCESS_SECRET;
  const originalRateLimitKeyPrefix = process.env.AUTH_RATE_LIMIT_KEY_PREFIX;
  const rateLimitKeyPrefix = `skyroute:m34:${database}:rate-limit`;
  process.env.JWT_ACCESS_SECRET = accessSecret;
  process.env.AUTH_RATE_LIMIT_KEY_PREFIX = rateLimitKeyPrefix;
  const options = createDatabaseOptions(process.env);
  const administrator = await createConnection({
    host: options.host,
    port: options.port,
    user: options.username,
    password: options.password,
  });
  let migration: DataSource | undefined;
  let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
  let redis: Redis | undefined;
  let databaseCreated = false;

  try {
    await administrator.query(
      `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    databaseCreated = true;
    migration = new DataSource(createDatabaseOptions({ ...process.env, DB_DATABASE: database }));
    await migration.initialize();
    await migration.runMigrations();
    assert.equal(await migration.showMigrations(), false);
    await migration.destroy();
    migration = undefined;

    process.env.DB_DATABASE = database;
    redis = new Redis({
      host: process.env.REDIS_HOST ?? '127.0.0.1',
      port: Number(process.env.REDIS_PORT ?? 6379),
      lazyConnect: true,
      maxRetriesPerRequest: 0,
    });
    await redis.connect();
    const { AppModule } = await import('../src/app.module');
    const { StructuredLoggerService } =
      await import('../src/common/logging/structured-logger.service');
    app = await NestFactory.create(AppModule, { bufferLogs: true });
    app.useLogger(app.get(StructuredLoggerService));
    app.flushLogs();
    await app.listen(0, '127.0.0.1');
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
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
            ...(accessToken === undefined ? {} : { authorization: `Bearer ${accessToken}` }),
            'x-correlation-id': `m34-${method.toLowerCase()}-${path.replaceAll('/', '-')}`,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    const register = async (email: string, displayName: string): Promise<AuthResponse> => {
      const password = 'M3.4 integration password 123!';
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
    const createDrone = async (
      token: string,
      displayName: string,
      maximumSpeedMps = 15,
    ): Promise<DroneResponse> => {
      const response = await request<DroneResponse>(
        'POST',
        '/drones',
        {
          displayName,
          customSpecs: {
            weightKg: 1.2,
            cruiseSpeedMps: Math.min(10, maximumSpeedMps),
            maxSpeedMps: maximumSpeedMps,
            maxWindSpeedMps: 10,
            nominalFlightMinutes: 25,
          },
        },
        token,
      );
      assert.equal(response.status, 201);
      return response.body;
    };
    const createStandardDrone = async (
      token: string,
      displayName: string,
      droneModelId: string,
    ): Promise<DroneResponse> => {
      const response = await request<DroneResponse>(
        'POST',
        '/drones',
        { displayName, droneModelId },
        token,
      );
      assert.equal(response.status, 201);
      return response.body;
    };
    const createBattery = async (
      token: string,
      droneId: string,
      name: string,
    ): Promise<BatteryResponse> => {
      const response = await request<BatteryResponse>(
        'POST',
        `/drones/${droneId}/batteries`,
        { name, capacityMilliampHours: 5000 },
        token,
      );
      assert.equal(response.status, 201);
      return response.body;
    };

    const owner = await register('owner@example.com', 'Flight plan owner');
    const other = await register('other@example.com', 'Other user');
    const { DroneModel } = await import('../src/modules/drone-catalog/entities/drone-model.entity');
    const { DroneModelStatus } =
      await import('../src/modules/drone-catalog/entities/drone-model.enums');
    const standardModel = await app
      .get(DataSource)
      .getRepository(DroneModel)
      .save(
        app.get(DataSource).getRepository(DroneModel).create({
          archivedAt: null,
          cruiseSpeedMps: '8.000',
          manufacturer: 'M3 validator',
          maxSpeedMps: '12.000',
          maxWindSpeedMps: '8.000',
          modelName: 'Standard limit',
          nominalFlightMinutes: '20.00',
          status: DroneModelStatus.ACTIVE,
          version: 1,
          weightKg: '1.000',
        }),
      );
    const ownerDrone = await createDrone(owner.accessToken, 'Owner drone');
    const ownerBattery = await createBattery(owner.accessToken, ownerDrone.id, 'Owner battery');
    const secondOwnerDrone = await createDrone(owner.accessToken, 'Second owner drone');
    const secondOwnerBattery = await createBattery(
      owner.accessToken,
      secondOwnerDrone.id,
      'Second owner battery',
    );
    const otherDrone = await createDrone(other.accessToken, 'Other drone');
    const otherBattery = await createBattery(other.accessToken, otherDrone.id, 'Other battery');
    const lowerLimitDrone = await createDrone(owner.accessToken, 'Lower limit drone', 5);
    const lowerLimitBattery = await createBattery(
      owner.accessToken,
      lowerLimitDrone.id,
      'Lower limit battery',
    );
    const standardDrone = await createStandardDrone(
      owner.accessToken,
      'Standard limit drone',
      standardModel.id,
    );
    const standardBattery = await createBattery(
      owner.accessToken,
      standardDrone.id,
      'Standard limit battery',
    );

    const invalidBatteryOwner = await request<ApiError>(
      'POST',
      '/flight-plans',
      {
        name: 'Invalid owner relation',
        userDroneId: ownerDrone.id,
        batteryId: otherBattery.id,
        scheduledAt,
      },
      owner.accessToken,
    );
    assertError(invalidBatteryOwner, 404, 'BATTERY_UNAVAILABLE', '/flight-plans');

    const invalidBatteryDrone = await request<ApiError>(
      'POST',
      '/flight-plans',
      {
        name: 'Invalid battery relation',
        userDroneId: ownerDrone.id,
        batteryId: secondOwnerBattery.id,
        scheduledAt,
      },
      owner.accessToken,
    );
    assertError(invalidBatteryDrone, 400, 'BATTERY_DRONE_MISMATCH', '/flight-plans');

    const createdFlightPlan = await request<FlightPlanResponse>(
      'POST',
      '/flight-plans',
      {
        name: 'Owner plan',
        userDroneId: ownerDrone.id,
        batteryId: ownerBattery.id,
        scheduledAt,
      },
      owner.accessToken,
    );
    assert.equal(createdFlightPlan.status, 201);
    assert.equal(createdFlightPlan.body.routeVersion, 0);
    assert.equal(createdFlightPlan.body.status, 'DRAFT');
    assert.equal(createdFlightPlan.body.waypoints.length, 0);

    const emptyLatestAnalyses = await request<LatestAnalysesResponse>(
      'GET',
      `/flight-plans/${createdFlightPlan.body.id}/analyses/latest`,
      undefined,
      owner.accessToken,
    );
    assert.equal(emptyLatestAnalyses.status, 200);
    assert.deepEqual(emptyLatestAnalyses.body, {
      currentCompleted: null,
      latestAttempt: null,
      latestCompleted: null,
    });

    const foreignLatestAnalyses = await request<ApiError>(
      'GET',
      `/flight-plans/${createdFlightPlan.body.id}/analyses/latest`,
      undefined,
      other.accessToken,
    );
    assertError(
      foreignLatestAnalyses,
      404,
      'FLIGHT_PLAN_NOT_FOUND',
      `/flight-plans/${createdFlightPlan.body.id}/analyses/latest`,
    );

    const filteredList = await request<FlightPlanListResponse>(
      'GET',
      '/flight-plans?status=DRAFT&search=Owner%20plan',
      undefined,
      owner.accessToken,
    );
    assert.equal(filteredList.status, 200);
    assert.equal(filteredList.body.items.length, 1);
    assert.equal(filteredList.body.items[0]?.id, createdFlightPlan.body.id);
    assert.equal(filteredList.body.items[0]?.routeComplete, false);
    assert.equal(filteredList.body.items[0]?.userDroneName, 'Owner drone');
    assert.equal(filteredList.body.items[0]?.batteryName, 'Owner battery');
    const invalidListFilter = await request<ApiError>(
      'GET',
      '/flight-plans?status=UNSUPPORTED',
      undefined,
      owner.accessToken,
    );
    assertError(invalidListFilter, 400, 'VALIDATION_ERROR', '/flight-plans');
    const otherUserList = await request<FlightPlanListResponse>(
      'GET',
      '/flight-plans',
      undefined,
      other.accessToken,
    );
    assert.equal(otherUserList.status, 200);
    assert.equal(otherUserList.body.items.length, 0);

    const emptyClone = await request<FlightPlanResponse>(
      'POST',
      `/flight-plans/${createdFlightPlan.body.id}/clone`,
      undefined,
      owner.accessToken,
    );
    assert.equal(emptyClone.status, 201);
    assert.equal(emptyClone.body.routeVersion, 0);
    assert.equal(emptyClone.body.waypoints.length, 0);
    const incompleteCalculation = await request<ApiError>(
      'GET',
      `/flight-plans/${emptyClone.body.id}/route-calculation`,
      undefined,
      owner.accessToken,
    );
    assertError(
      incompleteCalculation,
      400,
      'ROUTE_INCOMPLETE',
      `/flight-plans/${emptyClone.body.id}/route-calculation`,
    );

    const metadataUpdate = await request<FlightPlanResponse>(
      'PATCH',
      `/flight-plans/${createdFlightPlan.body.id}`,
      { name: 'Owner plan renamed' },
      owner.accessToken,
    );
    assert.equal(metadataUpdate.status, 200);
    assert.equal(metadataUpdate.body.routeVersion, 0);

    const scheduledUpdate = await request<FlightPlanResponse>(
      'PATCH',
      `/flight-plans/${createdFlightPlan.body.id}`,
      { scheduledAt: '2030-01-02T10:00:00.000Z', expectedRouteVersion: 0 },
      owner.accessToken,
    );
    assert.equal(scheduledUpdate.status, 200);
    assert.equal(scheduledUpdate.body.routeVersion, 1);

    const replacePayload = (
      expectedRouteVersion: number,
      latitude: number,
      longitude: number,
      speedMps = 10,
    ) => ({
      expectedRouteVersion,
      waypoints: [
        {
          order: 0,
          latitude,
          longitude,
          altitudeMeters: 30,
          speedMps,
          hoverSeconds: 0,
          type: 'HOME',
        },
        {
          order: 1,
          latitude: latitude + 0.01,
          longitude: longitude + 0.01,
          altitudeMeters: 35,
          speedMps,
          hoverSeconds: 5,
          type: 'WAYPOINT',
        },
      ],
    });
    const [firstReplace, secondReplace] = await Promise.all([
      request<FlightPlanResponse | ApiError>(
        'PUT',
        `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
        replacePayload(1, 10.762622, 106.660172),
        owner.accessToken,
      ),
      request<FlightPlanResponse | ApiError>(
        'PUT',
        `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
        replacePayload(1, 10.772622, 106.670172),
        owner.accessToken,
      ),
    ]);
    const concurrentResponses = [firstReplace, secondReplace];
    const successfulReplace = concurrentResponses.find(isFlightPlanResponse);
    const conflict = concurrentResponses.find(isRouteVersionConflict);
    if (successfulReplace === undefined || conflict === undefined) {
      throw new Error('Expected one successful replacement and one version conflict');
    }
    assertError(
      conflict,
      409,
      'ROUTE_VERSION_CONFLICT',
      `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
    );
    assert.equal(successfulReplace.body.routeVersion, 2);
    assert.equal(successfulReplace.body.waypoints.length, 2);
    assert.equal(successfulReplace.body.waypoints[0]?.type, 'HOME');
    assert.equal(
      successfulReplace.body.waypoints[0]?.longitude === 106.660172 ||
        successfulReplace.body.waypoints[0]?.longitude === 106.670172,
      true,
    );

    const detail = await request<FlightPlanResponse>(
      'GET',
      `/flight-plans/${createdFlightPlan.body.id}`,
      undefined,
      owner.accessToken,
    );
    assert.equal(detail.status, 200);
    assert.equal(detail.body.routeVersion, 2);
    assert.equal(detail.body.waypoints.length, 2);
    assert.equal(detail.body.waypoints[0]?.order, 0);
    assert.equal(detail.body.waypoints[1]?.order, 1);
    assert.equal(detail.body.waypoints[0]?.latitude, 10.762622);
    assert.equal(detail.body.waypoints[0]?.longitude, 106.660172);

    const calculation = await request<RouteCalculationResponse>(
      'GET',
      `/flight-plans/${createdFlightPlan.body.id}/route-calculation`,
      undefined,
      owner.accessToken,
    );
    assert.equal(calculation.status, 200);
    assert.equal(calculation.body.calculationVersion, 'mvp-v1');
    assert.equal(calculation.body.routeVersion, 2);
    assert.equal(calculation.body.segments.at(-1)?.type, 'RETURN_HOME');
    assert.ok(calculation.body.kpis.totalDistanceMeters > 0);
    assert.ok(calculation.body.kpis.returnTravelSeconds > 0);
    assert.ok(
      calculation.body.kpis.totalMissionSeconds > calculation.body.kpis.returnTravelSeconds,
    );
    const geometryRows: readonly Readonly<Record<string, unknown>>[] = await app
      .get(DataSource)
      .query(
        `SELECT ST_SRID(\`route_geometry\`) AS \`srid\`,
              ST_AsText(\`route_geometry\`, 'axis-order=long-lat') AS \`geometry_wkt\`
         FROM \`flight_plans\`
        WHERE \`id\` = ?`,
        [createdFlightPlan.body.id],
      );
    const geometry = geometryRows[0];
    if (geometry === undefined) throw new Error('Expected stored route geometry');
    assert.equal(Number(geometry.srid), 4326);
    assert.match(String(geometry.geometry_wkt), /106\.660172 10\.762622/);

    const homeOnly = await request<ApiError>(
      'PUT',
      `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
      {
        expectedRouteVersion: 2,
        waypoints: [
          {
            order: 0,
            latitude: 10.762622,
            longitude: 106.660172,
            altitudeMeters: 30,
            speedMps: 10,
            hoverSeconds: 0,
            type: 'HOME',
          },
        ],
      },
      owner.accessToken,
    );
    assertError(
      homeOnly,
      400,
      'WAYPOINT_REQUIRED',
      `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
    );
    const missingHome = await request<ApiError>(
      'PUT',
      `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
      {
        expectedRouteVersion: 2,
        waypoints: [
          {
            order: 0,
            latitude: 10.762622,
            longitude: 106.660172,
            altitudeMeters: 30,
            speedMps: 10,
            hoverSeconds: 0,
            type: 'WAYPOINT',
          },
          {
            order: 1,
            latitude: 10.772622,
            longitude: 106.670172,
            altitudeMeters: 30,
            speedMps: 10,
            hoverSeconds: 0,
            type: 'WAYPOINT',
          },
        ],
      },
      owner.accessToken,
    );
    assertError(
      missingHome,
      400,
      'HOME_POINT_REQUIRED',
      `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
    );
    const invalidCoordinate = await request<ApiError>(
      'PUT',
      `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
      replacePayload(2, 91, 106.660172),
      owner.accessToken,
    );
    assertError(
      invalidCoordinate,
      400,
      'VALIDATION_ERROR',
      `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
    );
    const unchangedAfterValidation = await request<FlightPlanResponse>(
      'GET',
      `/flight-plans/${createdFlightPlan.body.id}`,
      undefined,
      owner.accessToken,
    );
    assert.equal(unchangedAfterValidation.body.routeVersion, 2);
    assert.deepEqual(unchangedAfterValidation.body.waypoints, detail.body.waypoints);

    const customAtMaximum = await request<FlightPlanResponse>(
      'PUT',
      `/flight-plans/${emptyClone.body.id}/waypoints`,
      replacePayload(0, 10.762622, 106.660172, 15),
      owner.accessToken,
    );
    assert.equal(customAtMaximum.status, 200);
    assert.equal(customAtMaximum.body.routeVersion, 1);
    const customAboveMaximum = await request<ApiError>(
      'PUT',
      `/flight-plans/${emptyClone.body.id}/waypoints`,
      replacePayload(1, 10.762622, 106.660172, 15.001),
      owner.accessToken,
    );
    assertError(
      customAboveMaximum,
      400,
      'WAYPOINT_SPEED_EXCEEDS_DRONE_LIMIT',
      `/flight-plans/${emptyClone.body.id}/waypoints`,
    );
    const customRouteAfterLimitFailure = await request<FlightPlanResponse>(
      'GET',
      `/flight-plans/${emptyClone.body.id}`,
      undefined,
      owner.accessToken,
    );
    assert.equal(customRouteAfterLimitFailure.body.routeVersion, 1);
    assert.deepEqual(customRouteAfterLimitFailure.body.waypoints, customAtMaximum.body.waypoints);

    const rejectedLowerLimitDrone = await request<ApiError>(
      'PATCH',
      `/flight-plans/${emptyClone.body.id}`,
      {
        userDroneId: lowerLimitDrone.id,
        batteryId: lowerLimitBattery.id,
        expectedRouteVersion: 1,
      },
      owner.accessToken,
    );
    assertError(
      rejectedLowerLimitDrone,
      400,
      'WAYPOINT_SPEED_EXCEEDS_DRONE_LIMIT',
      `/flight-plans/${emptyClone.body.id}`,
    );
    const customRouteAfterDroneFailure = await request<FlightPlanResponse>(
      'GET',
      `/flight-plans/${emptyClone.body.id}`,
      undefined,
      owner.accessToken,
    );
    assert.equal(customRouteAfterDroneFailure.body.userDroneId, ownerDrone.id);
    assert.equal(customRouteAfterDroneFailure.body.routeVersion, 1);

    const standardFlightPlan = await request<FlightPlanResponse>(
      'POST',
      '/flight-plans',
      {
        name: 'Standard speed plan',
        userDroneId: standardDrone.id,
        batteryId: standardBattery.id,
        scheduledAt,
      },
      owner.accessToken,
    );
    assert.equal(standardFlightPlan.status, 201);
    const standardAtMaximum = await request<FlightPlanResponse>(
      'PUT',
      `/flight-plans/${standardFlightPlan.body.id}/waypoints`,
      replacePayload(0, 10.762622, 106.660172, 12),
      owner.accessToken,
    );
    assert.equal(standardAtMaximum.status, 200);
    const standardAboveMaximum = await request<ApiError>(
      'PUT',
      `/flight-plans/${standardFlightPlan.body.id}/waypoints`,
      replacePayload(1, 10.762622, 106.660172, 12.001),
      owner.accessToken,
    );
    assertError(
      standardAboveMaximum,
      400,
      'WAYPOINT_SPEED_EXCEEDS_DRONE_LIMIT',
      `/flight-plans/${standardFlightPlan.body.id}/waypoints`,
    );
    await app
      .get(DataSource)
      .query('UPDATE `drone_models` SET `status` = ? WHERE `id` = ?', [
        'INACTIVE',
        standardModel.id,
      ]);
    const inactiveStandardModel = await request<ApiError>(
      'PUT',
      `/flight-plans/${standardFlightPlan.body.id}/waypoints`,
      replacePayload(1, 10.762622, 106.660172, 12),
      owner.accessToken,
    );
    assertError(
      inactiveStandardModel,
      409,
      'DRONE_SPECIFICATION_UNAVAILABLE',
      `/flight-plans/${standardFlightPlan.body.id}/waypoints`,
    );
    const standardRouteAfterFailures = await request<FlightPlanResponse>(
      'GET',
      `/flight-plans/${standardFlightPlan.body.id}`,
      undefined,
      owner.accessToken,
    );
    assert.equal(standardRouteAfterFailures.body.routeVersion, 1);
    assert.deepEqual(standardRouteAfterFailures.body.waypoints, standardAtMaximum.body.waypoints);

    await app.get(DataSource).query(`
      CREATE TRIGGER \`m34_block_waypoint_insert\`
      BEFORE INSERT ON \`waypoints\`
      FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'verify transaction rollback'
    `);
    try {
      const failedReplacement = await request<ApiError>(
        'PUT',
        `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
        replacePayload(2, 10.782622, 106.680172),
        owner.accessToken,
      );
      assertError(
        failedReplacement,
        500,
        'INTERNAL_SERVER_ERROR',
        `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
      );
      assert.doesNotMatch(
        JSON.stringify(failedReplacement.body),
        /verify transaction rollback|QueryFailedError/,
      );
    } finally {
      await app.get(DataSource).query('DROP TRIGGER IF EXISTS `m34_block_waypoint_insert`');
    }
    const afterRollback = await request<FlightPlanResponse>(
      'GET',
      `/flight-plans/${createdFlightPlan.body.id}`,
      undefined,
      owner.accessToken,
    );
    assert.equal(afterRollback.status, 200);
    assert.equal(afterRollback.body.routeVersion, 2);
    assert.deepEqual(afterRollback.body.waypoints, detail.body.waypoints);
    const geometryAfterRollbackRows: readonly Readonly<Record<string, unknown>>[] = await app
      .get(DataSource)
      .query(
        `SELECT ST_AsText(\`route_geometry\`, 'axis-order=long-lat') AS \`geometry_wkt\`
         FROM \`flight_plans\`
        WHERE \`id\` = ?`,
        [createdFlightPlan.body.id],
      );
    assert.equal(geometryAfterRollbackRows[0]?.geometry_wkt, geometry.geometry_wkt);

    const invalidWaypoints = await request<ApiError>(
      'PUT',
      `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
      {
        expectedRouteVersion: 2,
        waypoints: [
          {
            order: 1,
            latitude: 10,
            longitude: 106,
            altitudeMeters: 30,
            speedMps: 10,
            hoverSeconds: 0,
            type: 'WAYPOINT',
          },
        ],
      },
      owner.accessToken,
    );
    assertError(
      invalidWaypoints,
      400,
      'VALIDATION_ERROR',
      `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
    );

    const crossOwnerResponses = await Promise.all([
      request<ApiError>(
        'GET',
        `/flight-plans/${createdFlightPlan.body.id}`,
        undefined,
        other.accessToken,
      ),
      request<ApiError>(
        'PATCH',
        `/flight-plans/${createdFlightPlan.body.id}`,
        { name: 'Taken over' },
        other.accessToken,
      ),
      request<ApiError>(
        'DELETE',
        `/flight-plans/${createdFlightPlan.body.id}`,
        undefined,
        other.accessToken,
      ),
      request<ApiError>(
        'PUT',
        `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
        { expectedRouteVersion: 2, waypoints: [] },
        other.accessToken,
      ),
      request<ApiError>(
        'POST',
        `/flight-plans/${createdFlightPlan.body.id}/clone`,
        undefined,
        other.accessToken,
      ),
      request<ApiError>(
        'GET',
        `/flight-plans/${createdFlightPlan.body.id}/route-calculation`,
        undefined,
        other.accessToken,
      ),
    ]);
    assertError(
      crossOwnerResponses[0],
      404,
      'FLIGHT_PLAN_NOT_FOUND',
      `/flight-plans/${createdFlightPlan.body.id}`,
    );
    assertError(
      crossOwnerResponses[1],
      404,
      'FLIGHT_PLAN_NOT_FOUND',
      `/flight-plans/${createdFlightPlan.body.id}`,
    );
    assertError(
      crossOwnerResponses[2],
      404,
      'FLIGHT_PLAN_NOT_FOUND',
      `/flight-plans/${createdFlightPlan.body.id}`,
    );
    assertError(
      crossOwnerResponses[3],
      404,
      'FLIGHT_PLAN_NOT_FOUND',
      `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
    );
    assertError(
      crossOwnerResponses[4],
      404,
      'FLIGHT_PLAN_NOT_FOUND',
      `/flight-plans/${createdFlightPlan.body.id}/clone`,
    );
    assertError(
      crossOwnerResponses[5],
      404,
      'FLIGHT_PLAN_NOT_FOUND',
      `/flight-plans/${createdFlightPlan.body.id}/route-calculation`,
    );

    const plansBeforeFailedClone = await request<FlightPlanListResponse>(
      'GET',
      '/flight-plans',
      undefined,
      owner.accessToken,
    );
    await app.get(DataSource).query(`
      CREATE TRIGGER \`m34_block_waypoint_clone\`
      BEFORE INSERT ON \`waypoints\`
      FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'verify clone rollback'
    `);
    try {
      const failedClone = await request<ApiError>(
        'POST',
        `/flight-plans/${createdFlightPlan.body.id}/clone`,
        undefined,
        owner.accessToken,
      );
      assertError(
        failedClone,
        500,
        'INTERNAL_SERVER_ERROR',
        `/flight-plans/${createdFlightPlan.body.id}/clone`,
      );
      assert.doesNotMatch(
        JSON.stringify(failedClone.body),
        /verify clone rollback|QueryFailedError/,
      );
    } finally {
      await app.get(DataSource).query('DROP TRIGGER IF EXISTS `m34_block_waypoint_clone`');
    }
    const plansAfterFailedClone = await request<FlightPlanListResponse>(
      'GET',
      '/flight-plans',
      undefined,
      owner.accessToken,
    );
    assert.equal(plansAfterFailedClone.body.items.length, plansBeforeFailedClone.body.items.length);

    const clone = await request<FlightPlanResponse>(
      'POST',
      `/flight-plans/${createdFlightPlan.body.id}/clone`,
      undefined,
      owner.accessToken,
    );
    assert.equal(clone.status, 201);
    assert.notEqual(clone.body.id, createdFlightPlan.body.id);
    assert.equal(clone.body.name, 'Copy of Owner plan renamed');
    assert.equal(clone.body.status, 'DRAFT');
    assert.equal(clone.body.routeVersion, 0);
    assert.deepEqual(
      clone.body.waypoints.map((waypoint) => ({
        latitude: waypoint.latitude,
        longitude: waypoint.longitude,
        order: waypoint.order,
        type: waypoint.type,
      })),
      detail.body.waypoints.map((waypoint) => ({
        latitude: waypoint.latitude,
        longitude: waypoint.longitude,
        order: waypoint.order,
        type: waypoint.type,
      })),
    );
    const cloneGeometryRows: readonly Readonly<Record<string, unknown>>[] = await app
      .get(DataSource)
      .query(
        `SELECT ST_AsText(\`route_geometry\`, 'axis-order=long-lat') AS \`geometry_wkt\`
         FROM \`flight_plans\`
        WHERE \`id\` = ?`,
        [clone.body.id],
      );
    assert.equal(cloneGeometryRows[0]?.geometry_wkt, geometry.geometry_wkt);

    const threePointRoute = {
      expectedRouteVersion: 0,
      waypoints: [
        {
          order: 0,
          latitude: 10.762622,
          longitude: 106.660172,
          altitudeMeters: 30,
          speedMps: 10,
          hoverSeconds: 0,
          type: 'HOME',
        },
        {
          order: 1,
          latitude: 10.772622,
          longitude: 106.670172,
          altitudeMeters: 35,
          speedMps: 9,
          hoverSeconds: 5,
          type: 'WAYPOINT',
        },
        {
          order: 2,
          latitude: 10.782622,
          longitude: 106.680172,
          altitudeMeters: 40,
          speedMps: 8,
          hoverSeconds: 3,
          type: 'WAYPOINT',
        },
      ],
    };
    const cloneWithThreePoints = await request<FlightPlanResponse>(
      'PUT',
      `/flight-plans/${clone.body.id}/waypoints`,
      threePointRoute,
      owner.accessToken,
    );
    assert.equal(cloneWithThreePoints.status, 200);
    assert.equal(cloneWithThreePoints.body.routeVersion, 1);
    assert.equal(cloneWithThreePoints.body.waypoints.length, 3);
    const threePointGeometryRows: readonly Readonly<Record<string, unknown>>[] = await app
      .get(DataSource)
      .query(
        `SELECT ST_AsText(\`route_geometry\`, 'axis-order=long-lat') AS \`geometry_wkt\`
           FROM \`flight_plans\`
          WHERE \`id\` = ?`,
        [clone.body.id],
      );
    assert.match(
      String(threePointGeometryRows[0]?.geometry_wkt),
      /106\.660172 10\.762622.*106\.670172 10\.772622.*106\.680172 10\.782622/,
    );

    const reorderedAndEditedRoute = await request<FlightPlanResponse>(
      'PUT',
      `/flight-plans/${clone.body.id}/waypoints`,
      {
        expectedRouteVersion: 1,
        waypoints: [
          threePointRoute.waypoints[0],
          {
            ...threePointRoute.waypoints[2],
            order: 1,
            altitudeMeters: 45,
            hoverSeconds: 2,
            speedMps: 7,
          },
          {
            ...threePointRoute.waypoints[1],
            order: 2,
            altitudeMeters: 42,
            hoverSeconds: 0,
            speedMps: 6,
          },
        ],
      },
      owner.accessToken,
    );
    assert.equal(reorderedAndEditedRoute.status, 200);
    assert.equal(reorderedAndEditedRoute.body.routeVersion, 2);
    assert.deepEqual(
      reorderedAndEditedRoute.body.waypoints.map((waypoint) => waypoint.longitude),
      [106.660172, 106.680172, 106.670172],
    );

    const routeAfterDelete = await request<FlightPlanResponse>(
      'PUT',
      `/flight-plans/${clone.body.id}/waypoints`,
      {
        expectedRouteVersion: 2,
        waypoints: [
          threePointRoute.waypoints[0],
          {
            ...threePointRoute.waypoints[2],
            order: 1,
            altitudeMeters: 45,
            hoverSeconds: 2,
            speedMps: 7,
          },
        ],
      },
      owner.accessToken,
    );
    assert.equal(routeAfterDelete.status, 200);
    assert.equal(routeAfterDelete.body.routeVersion, 3);
    assert.equal(routeAfterDelete.body.waypoints.length, 2);
    const cloneCalculation = await request<RouteCalculationResponse>(
      'GET',
      `/flight-plans/${clone.body.id}/route-calculation`,
      undefined,
      owner.accessToken,
    );
    assert.equal(cloneCalculation.status, 200);
    assert.equal(cloneCalculation.body.routeVersion, 3);
    assert.equal(cloneCalculation.body.segments.length, 2);
    assert.ok(cloneCalculation.body.kpis.totalDistanceMeters > 0);

    const geometryBeforeInvalidUpdateRows: readonly Readonly<Record<string, unknown>>[] = await app
      .get(DataSource)
      .query(
        `SELECT ST_AsText(\`route_geometry\`, 'axis-order=long-lat') AS \`geometry_wkt\`
           FROM \`flight_plans\`
          WHERE \`id\` = ?`,
        [clone.body.id],
      );
    const invalidCloneRoute = await request<ApiError>(
      'PUT',
      `/flight-plans/${clone.body.id}/waypoints`,
      { expectedRouteVersion: 3, waypoints: [threePointRoute.waypoints[0]] },
      owner.accessToken,
    );
    assertError(
      invalidCloneRoute,
      400,
      'WAYPOINT_REQUIRED',
      `/flight-plans/${clone.body.id}/waypoints`,
    );
    const cloneAfterInvalidUpdate = await request<FlightPlanResponse>(
      'GET',
      `/flight-plans/${clone.body.id}`,
      undefined,
      owner.accessToken,
    );
    assert.equal(cloneAfterInvalidUpdate.body.routeVersion, 3);
    assert.deepEqual(cloneAfterInvalidUpdate.body.waypoints, routeAfterDelete.body.waypoints);
    const geometryAfterInvalidUpdateRows: readonly Readonly<Record<string, unknown>>[] = await app
      .get(DataSource)
      .query(
        `SELECT ST_AsText(\`route_geometry\`, 'axis-order=long-lat') AS \`geometry_wkt\`
           FROM \`flight_plans\`
          WHERE \`id\` = ?`,
        [clone.body.id],
      );
    assert.equal(
      geometryAfterInvalidUpdateRows[0]?.geometry_wkt,
      geometryBeforeInvalidUpdateRows[0]?.geometry_wkt,
    );

    const concurrentRouteReplacement = {
      expectedRouteVersion: 3,
      waypoints: [
        threePointRoute.waypoints[0],
        {
          ...threePointRoute.waypoints[2],
          order: 1,
          latitude: 10.792622,
          longitude: 106.690172,
          speedMps: 7,
        },
      ],
    };
    const [calculationDuringRouteChange, routeChange] = await Promise.all([
      request<RouteCalculationResponse>(
        'GET',
        `/flight-plans/${clone.body.id}/route-calculation`,
        undefined,
        owner.accessToken,
      ),
      request<FlightPlanResponse>(
        'PUT',
        `/flight-plans/${clone.body.id}/waypoints`,
        concurrentRouteReplacement,
        owner.accessToken,
      ),
    ]);
    assert.equal(routeChange.status, 200);
    assert.equal(routeChange.body.routeVersion, 4);
    assert.equal(calculationDuringRouteChange.status, 200);
    assert.ok([3, 4].includes(calculationDuringRouteChange.body.routeVersion));
    const currentCloneCalculation = await request<RouteCalculationResponse>(
      'GET',
      `/flight-plans/${clone.body.id}/route-calculation`,
      undefined,
      owner.accessToken,
    );
    assert.equal(currentCloneCalculation.body.routeVersion, 4);
    const archivedClone = await request<FlightPlanResponse>(
      'DELETE',
      `/flight-plans/${clone.body.id}`,
      undefined,
      owner.accessToken,
    );
    assert.equal(archivedClone.status, 200);
    const archivedCloneGeometryRows: readonly Readonly<Record<string, unknown>>[] = await app
      .get(DataSource)
      .query(
        `SELECT ST_SRID(\`route_geometry\`) AS \`srid\`
           FROM \`flight_plans\`
          WHERE \`id\` = ?`,
        [clone.body.id],
      );
    assert.equal(Number(archivedCloneGeometryRows[0]?.srid), 4326);

    const dependencyUpdate = await request<FlightPlanResponse>(
      'PATCH',
      `/flight-plans/${createdFlightPlan.body.id}`,
      {
        userDroneId: secondOwnerDrone.id,
        batteryId: secondOwnerBattery.id,
        expectedRouteVersion: 2,
      },
      owner.accessToken,
    );
    assert.equal(dependencyUpdate.status, 200);
    assert.equal(dependencyUpdate.body.routeVersion, 3);
    assert.equal(dependencyUpdate.body.userDroneId, secondOwnerDrone.id);
    assert.equal(dependencyUpdate.body.batteryId, secondOwnerBattery.id);

    await app
      .get(DataSource)
      .query('UPDATE `flight_plans` SET `status` = ? WHERE `id` = ?', [
        'READY',
        createdFlightPlan.body.id,
      ]);
    const inputChangeFromReady = await request<FlightPlanResponse>(
      'PATCH',
      `/flight-plans/${createdFlightPlan.body.id}`,
      { reservePercent: 25, expectedRouteVersion: 3 },
      owner.accessToken,
    );
    assert.equal(inputChangeFromReady.status, 200);
    assert.equal(inputChangeFromReady.body.routeVersion, 4);
    assert.equal(inputChangeFromReady.body.status, 'DRAFT');

    await assert.rejects(
      app.get(DataSource).query('DELETE FROM `batteries` WHERE `id` = ?', [secondOwnerBattery.id]),
    );
    await assert.rejects(
      app.get(DataSource).query('DELETE FROM `user_drones` WHERE `id` = ?', [secondOwnerDrone.id]),
    );

    const archived = await request<FlightPlanResponse>(
      'DELETE',
      `/flight-plans/${createdFlightPlan.body.id}`,
      undefined,
      owner.accessToken,
    );
    assert.equal(archived.status, 200);
    assert.equal(archived.body.archived, true);
    const activeList = await request<FlightPlanListResponse>(
      'GET',
      '/flight-plans',
      undefined,
      owner.accessToken,
    );
    assert.equal(activeList.status, 200);
    assert.equal(
      activeList.body.items.some((plan) => plan.id === createdFlightPlan.body.id),
      false,
    );
    const archivedUpdate = await request<ApiError>(
      'PATCH',
      `/flight-plans/${createdFlightPlan.body.id}`,
      { name: 'Cannot update' },
      owner.accessToken,
    );
    assertError(
      archivedUpdate,
      409,
      'FLIGHT_PLAN_ARCHIVED',
      `/flight-plans/${createdFlightPlan.body.id}`,
    );
    const archivedWaypointUpdate = await request<ApiError>(
      'PUT',
      `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
      { expectedRouteVersion: 4, waypoints: [] },
      owner.accessToken,
    );
    assertError(
      archivedWaypointUpdate,
      409,
      'FLIGHT_PLAN_ARCHIVED',
      `/flight-plans/${createdFlightPlan.body.id}/waypoints`,
    );
    const archivedCalculation = await request<ApiError>(
      'GET',
      `/flight-plans/${createdFlightPlan.body.id}/route-calculation`,
      undefined,
      owner.accessToken,
    );
    assertError(
      archivedCalculation,
      409,
      'FLIGHT_PLAN_ARCHIVED',
      `/flight-plans/${createdFlightPlan.body.id}/route-calculation`,
    );
  } finally {
    if (app !== undefined) await app.close();
    if (migration?.isInitialized) await migration.destroy();
    if (redis !== undefined) {
      const keys = await redis.keys(`${rateLimitKeyPrefix}:*`);
      if (keys.length > 0) {
        await redis.del(...keys);
      }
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
  }
}

void run()
  .then(() => process.stdout.write('M3.4-M3.12 API verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
