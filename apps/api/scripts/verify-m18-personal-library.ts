import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';

import { NestFactory } from '@nestjs/core';
import { config as loadEnvironmentFile } from 'dotenv';
import Redis from 'ioredis';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { DroneModel } from '../src/modules/drone-catalog/entities/drone-model.entity';
import { DroneModelStatus } from '../src/modules/drone-catalog/entities/drone-model.enums';
import { Battery } from '../src/modules/user-drones/entities/battery.entity';
import { UserDrone } from '../src/modules/user-drones/entities/user-drone.entity';
import {
  BatteryStatus,
  UserDroneStatus,
} from '../src/modules/user-drones/entities/user-drone.enums';

type AuthenticationResponse = Readonly<{ accessToken: string; user: Readonly<{ id: string }> }>;
type ErrorResponse = Readonly<{ error: Readonly<{ code: string }>; success: false }>;
type FlightPlanResponse = Readonly<{
  batteryId: string;
  id: string;
  routeVersion: number;
  sourceTemplateId: string | null;
  sourceTemplateVersionId: string | null;
  userDroneId: string;
}>;
type TemplatePoi = Readonly<{
  description: string | null;
  title: string;
  type: 'PHOTO' | 'SCENIC' | 'VIDEO';
}>;
type TemplateWaypoint = Readonly<{
  id: string;
  latitude: number;
  longitude: number;
  order: number;
  poi: TemplatePoi | null;
}>;
type TemplateResponse = Readonly<{
  id: string;
  name: string;
  poiCount: number;
  saveCount: number;
  savedByCurrentUser: boolean;
  status: string;
  useCount: number;
  usedByCurrentUser: boolean;
  versionId: string;
  versionNumber: number;
  waypoints: readonly TemplateWaypoint[];
}>;
type TemplateVersionResponse = Readonly<{
  id: string;
  isCurrent: boolean;
  isPending: boolean;
  poiCount: number;
  versionNumber: number;
}>;
type TemplateVersionDetailResponse = TemplateVersionResponse &
  Readonly<{ waypoints: readonly TemplateWaypoint[] }>;
type UsedTemplatePage = Readonly<{
  items: readonly Readonly<{
    currentAvailability: string;
    lastUsedVersionNumber: number | null;
    template: TemplateResponse | null;
    timesUsedByCurrentUser: number;
  }>[];
}>;
type TemplatePage = Readonly<{ items: readonly TemplateResponse[]; total: number }>;
type HttpResponse<T> = Readonly<{ body: T; status: number }>;

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

function addressPort(value: string | AddressInfo | null): number {
  if (value === null || typeof value === 'string') throw new Error('Expected a TCP address');
  return value.port;
}

async function asJson<T>(response: Response): Promise<HttpResponse<T>> {
  const text = await response.text();
  return {
    body: (text.length === 0 ? undefined : JSON.parse(text)) as T,
    status: response.status,
  };
}

async function run(): Promise<void> {
  const suffix = `${process.pid}_${Date.now()}`;
  const database = `skyroute_m18_${suffix}`;
  assert.match(database, /^skyroute_m18_\d+_\d+$/);
  const originalDatabase = process.env.DB_DATABASE;
  const originalAccessSecret = process.env.JWT_ACCESS_SECRET;
  const originalQueuePrefix = process.env.ANALYSIS_QUEUE_PREFIX;
  const originalRateLimitPrefix = process.env.AUTH_RATE_LIMIT_KEY_PREFIX;
  const originalWorker = process.env.ANALYSIS_WORKER_ENABLED;
  const rateLimitPrefix = `skyroute:m18:${suffix}`;
  process.env.JWT_ACCESS_SECRET = 'm18-verifier-access-secret-at-least-32-characters';
  process.env.ANALYSIS_QUEUE_PREFIX = `m18-${suffix}`;
  process.env.AUTH_RATE_LIMIT_KEY_PREFIX = rateLimitPrefix;
  process.env.ANALYSIS_WORKER_ENABLED = 'false';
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
    app = await NestFactory.create(AppModule, { logger: false });
    await app.listen(0, '127.0.0.1');
    const server = app.getHttpServer() as unknown as { address(): string | AddressInfo | null };
    const endpoint = `http://127.0.0.1:${addressPort(server.address())}`;
    const dataSource = app.get(DataSource);
    const password = 'M18 verifier password 123!';

    const request = async <T>(
      method: 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT',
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
            'x-correlation-id': `m18-${method}-${path}`,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    const registerAndLogin = async (
      email: string,
      displayName: string,
    ): Promise<AuthenticationResponse> => {
      const registered = await request<Readonly<{ id: string }>>('POST', '/auth/register', {
        displayName,
        email,
        password,
      });
      assert.equal(registered.status, 201);
      const login = await request<AuthenticationResponse>('POST', '/auth/login', {
        email,
        password,
      });
      assert.equal(login.status, 200);
      return login.body;
    };
    const owner = await registerAndLogin('m18-owner@example.test', 'M18 Owner');
    const viewer = await registerAndLogin('m18-viewer@example.test', 'M18 Viewer');
    const secondViewer = await registerAndLogin(
      'm18-second-viewer@example.test',
      'M18 Second Viewer',
    );
    const invalidViewer = await registerAndLogin(
      'm18-invalid-viewer@example.test',
      'M18 Invalid Viewer',
    );

    const createAircraft = async (ownerId: string, label: string) => {
      const drones = dataSource.getRepository(UserDrone);
      const drone = await drones.save(
        drones.create({
          archivedAt: null,
          customSpecs: {
            cruiseSpeedMps: 12,
            maxSpeedMps: 18,
            maxWindSpeedMps: 10,
            nominalFlightMinutes: 30,
            weightKg: 1.2,
          },
          displayName: `${label} drone`,
          droneModel: null,
          droneModelId: null,
          isCustomConfiguration: true,
          ownerId,
          status: UserDroneStatus.ACTIVE,
        }),
      );
      const batteries = dataSource.getRepository(Battery);
      const battery = await batteries.save(
        batteries.create({
          archivedAt: null,
          capacity: '5000.000',
          cycleCount: 1,
          healthPercent: '100.00',
          name: `${label} battery`,
          status: BatteryStatus.ACTIVE,
          userDroneId: drone.id,
        }),
      );
      return { batteryId: battery.id, droneId: drone.id };
    };
    const ownerAircraft = await createAircraft(owner.user.id, 'Owner');
    const viewerAircraft = await createAircraft(viewer.user.id, 'Viewer');
    const secondViewerAircraft = await createAircraft(secondViewer.user.id, 'Second viewer');
    const archivedModels = dataSource.getRepository(DroneModel);
    const archivedModel = await archivedModels.save(
      archivedModels.create({
        archivedAt: new Date(),
        cruiseSpeedMps: '10.000',
        effectiveAt: new Date(),
        manufacturer: 'M18 verifier',
        maxSpeedMps: '16.000',
        maxWindSpeedMps: '8.000',
        modelName: 'Archived model',
        nominalFlightMinutes: '24.00',
        publishedAt: new Date(),
        status: DroneModelStatus.ARCHIVED,
        version: 1,
        weightKg: '1.000',
      }),
    );
    const invalidDrones = dataSource.getRepository(UserDrone);
    const invalidDrone = await invalidDrones.save(
      invalidDrones.create({
        archivedAt: null,
        customSpecs: null,
        displayName: 'Archived model drone',
        droneModel: archivedModel,
        droneModelId: archivedModel.id,
        isCustomConfiguration: false,
        ownerId: invalidViewer.user.id,
        status: UserDroneStatus.ACTIVE,
      }),
    );
    const invalidBatteries = dataSource.getRepository(Battery);
    const invalidBattery = await invalidBatteries.save(
      invalidBatteries.create({
        archivedAt: null,
        capacity: '5000.000',
        cycleCount: 1,
        healthPercent: '100.00',
        name: 'Invalid viewer battery',
        status: BatteryStatus.ACTIVE,
        userDroneId: invalidDrone.id,
      }),
    );
    const scheduledAt = new Date(Date.now() + 86_400_000).toISOString();
    const sourcePlan = await request<FlightPlanResponse>(
      'POST',
      '/flight-plans',
      {
        batteryId: ownerAircraft.batteryId,
        name: 'M18 source plan',
        reservePercent: 20,
        scheduledAt,
        userDroneId: ownerAircraft.droneId,
      },
      owner.accessToken,
    );
    assert.equal(sourcePlan.status, 201);
    const routeV1 = await request<FlightPlanResponse>(
      'PUT',
      `/flight-plans/${sourcePlan.body.id}/waypoints`,
      {
        expectedRouteVersion: 0,
        waypoints: [
          {
            altitudeMeters: 30,
            hoverSeconds: 0,
            latitude: 10.77,
            longitude: 106.69,
            order: 0,
            speedMps: 5,
            type: 'HOME',
          },
          {
            altitudeMeters: 45,
            hoverSeconds: 5,
            latitude: 10.78,
            longitude: 106.7,
            order: 1,
            speedMps: 6,
            type: 'WAYPOINT',
          },
        ],
      },
      owner.accessToken,
    );
    assert.equal(routeV1.status, 200);

    const createdTemplate = await request<TemplateResponse>(
      'POST',
      '/flight-plan-templates',
      {
        category: 'URBAN',
        description: 'M18 isolated runtime template',
        name: 'M18 template',
        sourceFlightPlanId: sourcePlan.body.id,
      },
      owner.accessToken,
    );
    assert.equal(createdTemplate.status, 201);
    const templateId = createdTemplate.body.id;
    const versionOneId = createdTemplate.body.versionId;
    const ownerSave = await request<ErrorResponse>(
      'PUT',
      `/flight-plan-templates/${templateId}/save`,
      undefined,
      owner.accessToken,
    );
    assert.equal(ownerSave.status, 409);
    assert.equal(ownerSave.body.error.code, 'FLIGHT_PLAN_TEMPLATE_SAVE_NOT_ALLOWED');
    const published = await request<TemplateResponse>(
      'POST',
      `/flight-plan-templates/${templateId}/publish`,
      undefined,
      owner.accessToken,
    );
    assert.equal(published.status, 201);
    assert.equal(published.body.versionNumber, 1);
    assert.equal(published.body.poiCount, 0);
    assert.ok(published.body.waypoints.every((waypoint) => waypoint.poi === null));

    const invalidInventory = await request<
      readonly Readonly<{
        flightPlanSpecification: Readonly<{ available: boolean; reason?: string }>;
        id: string;
      }>[]
    >('GET', '/drones', undefined, invalidViewer.accessToken);
    assert.equal(invalidInventory.status, 200);
    assert.deepEqual(invalidInventory.body, [
      {
        ...invalidInventory.body[0],
        flightPlanSpecification: {
          available: false,
          reason: 'DRONE_MODEL_UNAVAILABLE',
        },
        id: invalidDrone.id,
      },
    ]);
    const plansBeforeRejectedUse = await dataSource.query<readonly { count: string }[]>(
      'SELECT COUNT(*) AS count FROM flight_plans',
    );
    const rejectedUse = await request<ErrorResponse>(
      'POST',
      `/flight-plan-templates/${templateId}/use`,
      {
        batteryId: invalidBattery.id,
        name: 'Rejected archived-model plan',
        scheduledAt,
        userDroneId: invalidDrone.id,
      },
      invalidViewer.accessToken,
    );
    assert.equal(rejectedUse.status, 409);
    assert.equal(rejectedUse.body.error.code, 'DRONE_SPECIFICATION_UNAVAILABLE');
    const plansAfterRejectedUse = await dataSource.query<readonly { count: string }[]>(
      'SELECT COUNT(*) AS count FROM flight_plans',
    );
    assert.equal(plansAfterRejectedUse[0]?.count, plansBeforeRejectedUse[0]?.count);
    const detailAfterRejectedUse = await request<TemplateResponse>(
      'GET',
      `/flight-plan-templates/${templateId}`,
      undefined,
      invalidViewer.accessToken,
    );
    assert.equal(detailAfterRejectedUse.body.useCount, 0);
    assert.equal(detailAfterRejectedUse.body.usedByCurrentUser, false);
    const invalidViewerUsed = await request<UsedTemplatePage>(
      'GET',
      '/flight-plan-templates/used?page=1&pageSize=20',
      undefined,
      invalidViewer.accessToken,
    );
    assert.equal(invalidViewerUsed.body.items.length, 0);
    const invalidViewerRating = await request<ErrorResponse>(
      'PUT',
      `/flight-plan-templates/${templateId}/rating`,
      { score: 5, templateVersionId: versionOneId },
      invalidViewer.accessToken,
    );
    assert.equal(invalidViewerRating.status, 409);
    assert.equal(invalidViewerRating.body.error.code, 'FLIGHT_PLAN_TEMPLATE_RATING_NOT_ALLOWED');

    const authorDroneAttempt = await request<ErrorResponse>(
      'POST',
      `/flight-plan-templates/${templateId}/use`,
      {
        batteryId: viewerAircraft.batteryId,
        name: 'Rejected author drone',
        scheduledAt,
        userDroneId: ownerAircraft.droneId,
      },
      viewer.accessToken,
    );
    assert.equal(authorDroneAttempt.status, 404);
    assert.equal(authorDroneAttempt.body.error.code, 'USER_DRONE_UNAVAILABLE');
    const authorBatteryAttempt = await request<ErrorResponse>(
      'POST',
      `/flight-plan-templates/${templateId}/use`,
      {
        batteryId: ownerAircraft.batteryId,
        name: 'Rejected author battery',
        scheduledAt,
        userDroneId: viewerAircraft.droneId,
      },
      viewer.accessToken,
    );
    assert.equal(authorBatteryAttempt.status, 404);
    assert.equal(authorBatteryAttempt.body.error.code, 'BATTERY_UNAVAILABLE');

    const normalInvalidPlan = await request<FlightPlanResponse>(
      'POST',
      '/flight-plans',
      {
        batteryId: invalidBattery.id,
        name: 'Normal archived-model plan',
        reservePercent: 20,
        scheduledAt,
        userDroneId: invalidDrone.id,
      },
      invalidViewer.accessToken,
    );
    assert.equal(normalInvalidPlan.status, 201);
    const normalInvalidRoute = await request<ErrorResponse>(
      'PUT',
      `/flight-plans/${normalInvalidPlan.body.id}/waypoints`,
      {
        expectedRouteVersion: 0,
        waypoints: published.body.waypoints.map((waypoint) => ({
          altitudeMeters: 30,
          hoverSeconds: 0,
          latitude: waypoint.latitude,
          longitude: waypoint.longitude,
          order: waypoint.order,
          speedMps: 1,
          type: waypoint.order === 0 ? 'HOME' : 'WAYPOINT',
        })),
      },
      invalidViewer.accessToken,
    );
    assert.equal(normalInvalidRoute.status, 409);
    assert.equal(normalInvalidRoute.body.error.code, 'DRONE_SPECIFICATION_UNAVAILABLE');

    const saveResults = await Promise.all([
      request<{ saved: true }>(
        'PUT',
        `/flight-plan-templates/${templateId}/save`,
        undefined,
        viewer.accessToken,
      ),
      request<{ saved: true }>(
        'PUT',
        `/flight-plan-templates/${templateId}/save`,
        undefined,
        viewer.accessToken,
      ),
      request<{ saved: true }>(
        'PUT',
        `/flight-plan-templates/${templateId}/save`,
        undefined,
        secondViewer.accessToken,
      ),
    ]);
    assert.deepEqual(saveResults.map((item) => item.status).sort(), [200, 200, 200]);
    const saved = await request<TemplatePage>(
      'GET',
      '/flight-plan-templates/saved?page=1&pageSize=20',
      undefined,
      viewer.accessToken,
    );
    assert.equal(saved.body.total, 1);
    assert.equal(saved.body.items[0]?.savedByCurrentUser, true);
    assert.equal(saved.body.items[0]?.saveCount, 2);
    assert.equal(saved.body.items[0]?.useCount, 0);
    const secondViewerSaved = await request<TemplatePage>(
      'GET',
      '/flight-plan-templates/saved?page=1&pageSize=20',
      undefined,
      secondViewer.accessToken,
    );
    assert.equal(secondViewerSaved.body.items[0]?.savedByCurrentUser, true);
    assert.equal(secondViewerSaved.body.items[0]?.saveCount, 2);
    const sorted = await request<TemplatePage>(
      'GET',
      '/flight-plan-templates?sort=MOST_SAVED&page=1&pageSize=20',
      undefined,
      viewer.accessToken,
    );
    assert.equal(sorted.body.items[0]?.id, templateId);

    const firstUse = await request<FlightPlanResponse>(
      'POST',
      `/flight-plan-templates/${templateId}/use`,
      {
        batteryId: viewerAircraft.batteryId,
        name: 'M18 plan from V1',
        scheduledAt,
        userDroneId: viewerAircraft.droneId,
      },
      viewer.accessToken,
    );
    assert.equal(firstUse.status, 201);
    assert.equal(firstUse.body.userDroneId, viewerAircraft.droneId);
    assert.equal(firstUse.body.batteryId, viewerAircraft.batteryId);
    const firstUseOwnership = await dataSource.query<readonly { owner_id: string }[]>(
      'SELECT owner_id FROM flight_plans WHERE id = ?',
      [firstUse.body.id],
    );
    assert.equal(String(firstUseOwnership[0]?.owner_id), viewer.user.id);
    assert.equal(firstUse.body.sourceTemplateVersionId, versionOneId);
    const secondViewerUse = await request<FlightPlanResponse>(
      'POST',
      `/flight-plan-templates/${templateId}/use`,
      {
        batteryId: secondViewerAircraft.batteryId,
        name: 'M18 second viewer plan from V1',
        scheduledAt,
        userDroneId: secondViewerAircraft.droneId,
      },
      secondViewer.accessToken,
    );
    assert.equal(secondViewerUse.status, 201);
    assert.equal(secondViewerUse.body.sourceTemplateVersionId, versionOneId);
    const detailAfterFirstUses = await request<TemplateResponse>(
      'GET',
      `/flight-plan-templates/${templateId}`,
      undefined,
      viewer.accessToken,
    );
    assert.equal(detailAfterFirstUses.body.saveCount, 2);
    assert.equal(detailAfterFirstUses.body.useCount, 2);
    assert.equal(detailAfterFirstUses.body.savedByCurrentUser, true);
    assert.equal(detailAfterFirstUses.body.usedByCurrentUser, true);
    const usedV1 = await request<UsedTemplatePage>(
      'GET',
      '/flight-plan-templates/used?page=1&pageSize=20',
      undefined,
      viewer.accessToken,
    );
    assert.equal(usedV1.body.items[0]?.lastUsedVersionNumber, 1);
    assert.equal(usedV1.body.items[0]?.timesUsedByCurrentUser, 1);

    const renamed = await request<TemplateResponse>(
      'PATCH',
      `/flight-plan-templates/${templateId}`,
      { name: 'M18 renamed template' },
      owner.accessToken,
    );
    assert.equal(renamed.body.name, 'M18 renamed template');
    const versionsBefore = await request<readonly TemplateVersionResponse[]>(
      'GET',
      `/flight-plan-templates/${templateId}/versions`,
      undefined,
      owner.accessToken,
    );
    assert.equal(versionsBefore.body.length, 1);
    const viewerVersions = await request<ErrorResponse>(
      'GET',
      `/flight-plan-templates/${templateId}/versions`,
      undefined,
      viewer.accessToken,
    );
    assert.equal(viewerVersions.status, 404);

    const routeV2 = await request<FlightPlanResponse>(
      'PUT',
      `/flight-plans/${sourcePlan.body.id}/waypoints`,
      {
        expectedRouteVersion: routeV1.body.routeVersion,
        waypoints: [
          {
            altitudeMeters: 30,
            hoverSeconds: 0,
            latitude: 10.77,
            longitude: 106.69,
            order: 0,
            speedMps: 5,
            type: 'HOME',
          },
          {
            altitudeMeters: 55,
            hoverSeconds: 8,
            latitude: 10.79,
            longitude: 106.72,
            order: 1,
            speedMps: 7,
            type: 'WAYPOINT',
          },
        ],
      },
      owner.accessToken,
    );
    assert.equal(routeV2.status, 200);
    const pendingAttempts = await Promise.all([
      request<TemplateVersionResponse>(
        'POST',
        `/flight-plan-templates/${templateId}/versions`,
        { sourceFlightPlanId: sourcePlan.body.id },
        owner.accessToken,
      ),
      request<TemplateVersionResponse | ErrorResponse>(
        'POST',
        `/flight-plan-templates/${templateId}/versions`,
        { sourceFlightPlanId: sourcePlan.body.id },
        owner.accessToken,
      ),
    ]);
    assert.deepEqual(pendingAttempts.map((item) => item.status).sort(), [201, 409]);
    const versionsPending = await request<readonly TemplateVersionResponse[]>(
      'GET',
      `/flight-plan-templates/${templateId}/versions`,
      undefined,
      owner.accessToken,
    );
    const pending = versionsPending.body.find((version) => version.isPending);
    assert.ok(pending);
    assert.equal(pending.poiCount, 0);
    const pendingDetail = await request<TemplateVersionDetailResponse>(
      'GET',
      `/flight-plan-templates/${templateId}/versions/${pending.id}`,
      undefined,
      owner.accessToken,
    );
    assert.equal(pendingDetail.status, 200);
    const pendingPoiWaypoint = pendingDetail.body.waypoints.find(
      (waypoint) => waypoint.order === 1,
    );
    assert.ok(pendingPoiWaypoint);
    const geometryBeforePoi = await dataSource.query<
      readonly Readonly<{ geometry_wkt: string; id: string }>[]
    >(
      `SELECT id, ST_AsText(geometry, 'axis-order=long-lat') AS geometry_wkt
         FROM flight_plan_template_version_waypoints
        WHERE version_id = ?
        ORDER BY \`order\` ASC`,
      [pending.id],
    );
    const viewerPending = await request<ErrorResponse>(
      'GET',
      `/flight-plan-templates/${templateId}/versions/${pending.id}`,
      undefined,
      viewer.accessToken,
    );
    assert.equal(viewerPending.status, 404);
    const viewerPoiUpdate = await request<ErrorResponse>(
      'PATCH',
      `/flight-plan-templates/${templateId}/versions/${pending.id}/waypoints/${pendingPoiWaypoint.id}/poi`,
      {
        poi: { description: 'Must not persist', title: 'Foreign update', type: 'PHOTO' },
      },
      viewer.accessToken,
    );
    assert.equal(viewerPoiUpdate.status, 404);
    const updatedPending = await request<TemplateVersionDetailResponse>(
      'PATCH',
      `/flight-plan-templates/${templateId}/versions/${pending.id}/waypoints/${pendingPoiWaypoint.id}/poi`,
      {
        poi: {
          description: 'Quay toan canh theo thu tu tuyen bay.',
          title: 'Hai dang Vung Tau',
          type: 'VIDEO',
        },
      },
      owner.accessToken,
    );
    assert.equal(updatedPending.status, 200);
    assert.equal(updatedPending.body.poiCount, 1);
    assert.deepEqual(
      updatedPending.body.waypoints.find((waypoint) => waypoint.id === pendingPoiWaypoint.id)?.poi,
      {
        description: 'Quay toan canh theo thu tu tuyen bay.',
        title: 'Hai dang Vung Tau',
        type: 'VIDEO',
      },
    );
    const geometryAfterPoi = await dataSource.query<
      readonly Readonly<{ geometry_wkt: string; id: string }>[]
    >(
      `SELECT id, ST_AsText(geometry, 'axis-order=long-lat') AS geometry_wkt
         FROM flight_plan_template_version_waypoints
        WHERE version_id = ?
        ORDER BY \`order\` ASC`,
      [pending.id],
    );
    assert.deepEqual(geometryAfterPoi, geometryBeforePoi);
    const currentPoiUpdate = await request<ErrorResponse>(
      'PATCH',
      `/flight-plan-templates/${templateId}/versions/${versionOneId}/waypoints/${pendingPoiWaypoint.id}/poi`,
      { poi: { title: 'Immutable V1', type: 'SCENIC' } },
      owner.accessToken,
    );
    assert.equal(currentPoiUpdate.status, 409);
    const publicBeforePromotion = await request<TemplateResponse>(
      'GET',
      `/flight-plan-templates/${templateId}`,
      undefined,
      viewer.accessToken,
    );
    assert.equal(publicBeforePromotion.body.versionNumber, 1);
    assert.equal(publicBeforePromotion.body.poiCount, 0);
    assert.ok(publicBeforePromotion.body.waypoints.every((waypoint) => waypoint.poi === null));
    const promoted = await request<TemplateVersionResponse>(
      'POST',
      `/flight-plan-templates/${templateId}/versions/${pending.id}/publish`,
      undefined,
      owner.accessToken,
    );
    assert.equal(promoted.status, 201);
    assert.equal(promoted.body.isCurrent, true);
    assert.equal(promoted.body.versionNumber, 2);
    const publicAfterPromotion = await request<TemplateResponse>(
      'GET',
      `/flight-plan-templates/${templateId}`,
      undefined,
      viewer.accessToken,
    );
    assert.equal(publicAfterPromotion.body.versionNumber, 2);
    assert.equal(publicAfterPromotion.body.poiCount, 1);
    assert.deepEqual(
      publicAfterPromotion.body.waypoints.find((waypoint) => waypoint.order === 1)?.poi,
      {
        description: 'Quay toan canh theo thu tu tuyen bay.',
        title: 'Hai dang Vung Tau',
        type: 'VIDEO',
      },
    );
    assert.equal(publicAfterPromotion.body.saveCount, 2);
    assert.equal(publicAfterPromotion.body.useCount, 2);
    const persistedPoiRows = await dataSource.query<
      readonly Readonly<{
        poi_description: string | null;
        poi_title: string | null;
        poi_type: string | null;
        version_id: string;
      }>[]
    >(
      `SELECT version_id, poi_type, poi_title, poi_description
         FROM flight_plan_template_version_waypoints
        WHERE version_id IN (?, ?)
        ORDER BY version_id ASC, \`order\` ASC`,
      [versionOneId, pending.id],
    );
    const versionOnePoiRows = persistedPoiRows.filter((row) => row.version_id === versionOneId);
    const versionTwoPoiRows = persistedPoiRows.filter((row) => row.version_id === pending.id);
    assert.ok(versionOnePoiRows.every((row) => row.poi_type === null));
    assert.equal(versionTwoPoiRows.filter((row) => row.poi_type !== null).length, 1);
    assert.deepEqual(
      versionTwoPoiRows.find((row) => row.poi_type !== null),
      expectPoiRow(pending.id),
    );
    const persistedV1 = await dataSource.query<readonly { source_template_version_id: string }[]>(
      'SELECT source_template_version_id FROM flight_plans WHERE id = ?',
      [firstUse.body.id],
    );
    assert.equal(String(persistedV1[0]?.source_template_version_id), versionOneId);

    const secondUse = await request<FlightPlanResponse>(
      'POST',
      `/flight-plan-templates/${templateId}/use`,
      {
        batteryId: viewerAircraft.batteryId,
        name: 'M18 plan from V2',
        scheduledAt,
        userDroneId: viewerAircraft.droneId,
      },
      viewer.accessToken,
    );
    assert.equal(secondUse.body.sourceTemplateVersionId, pending.id);
    const ownerMetrics = await request<TemplateResponse>(
      'GET',
      `/flight-plan-templates/${templateId}`,
      undefined,
      owner.accessToken,
    );
    assert.equal(ownerMetrics.body.saveCount, 2);
    assert.equal(ownerMetrics.body.useCount, 3);
    assert.equal(ownerMetrics.body.savedByCurrentUser, false);
    assert.equal(ownerMetrics.body.usedByCurrentUser, false);
    const archivedUsedPlan = await request<FlightPlanResponse>(
      'DELETE',
      `/flight-plans/${secondViewerUse.body.id}`,
      undefined,
      secondViewer.accessToken,
    );
    assert.equal(archivedUsedPlan.status, 200);
    const metricsAfterPlanArchive = await request<TemplateResponse>(
      'GET',
      `/flight-plan-templates/${templateId}`,
      undefined,
      owner.accessToken,
    );
    assert.equal(metricsAfterPlanArchive.body.useCount, 3);
    const unpublish = await request<TemplateResponse>(
      'POST',
      `/flight-plan-templates/${templateId}/unpublish`,
      undefined,
      owner.accessToken,
    );
    assert.equal(unpublish.status, 201);
    assert.equal(unpublish.body.saveCount, 2);
    assert.equal(unpublish.body.useCount, 3);
    const savedAfterUnpublish = await request<TemplatePage>(
      'GET',
      '/flight-plan-templates/saved?page=1&pageSize=20',
      undefined,
      viewer.accessToken,
    );
    assert.equal(savedAfterUnpublish.body.total, 0);
    const usedAfterUnpublish = await request<UsedTemplatePage>(
      'GET',
      '/flight-plan-templates/used?page=1&pageSize=20',
      undefined,
      viewer.accessToken,
    );
    assert.equal(usedAfterUnpublish.body.items[0]?.currentAvailability, 'UNAVAILABLE');
    assert.equal(usedAfterUnpublish.body.items[0]?.template, null);
    assert.equal(usedAfterUnpublish.body.items[0]?.timesUsedByCurrentUser, 2);
    const secondViewerUsedAfterUnpublish = await request<UsedTemplatePage>(
      'GET',
      '/flight-plan-templates/used?page=1&pageSize=20',
      undefined,
      secondViewer.accessToken,
    );
    assert.equal(secondViewerUsedAfterUnpublish.body.items[0]?.currentAvailability, 'UNAVAILABLE');
    assert.equal(secondViewerUsedAfterUnpublish.body.items[0]?.timesUsedByCurrentUser, 1);
    const unsaved = await request<{ saved: false }>(
      'DELETE',
      `/flight-plan-templates/${templateId}/save`,
      undefined,
      viewer.accessToken,
    );
    assert.equal(unsaved.status, 200);
    assert.equal(unsaved.body.saved, false);
    const secondViewerUnsaved = await request<{ saved: false }>(
      'DELETE',
      `/flight-plan-templates/${templateId}/save`,
      undefined,
      secondViewer.accessToken,
    );
    assert.equal(secondViewerUnsaved.status, 200);
    const saveRows = await dataSource.query<readonly { count: string }[]>(
      'SELECT COUNT(*) AS count FROM saved_flight_plan_templates',
    );
    assert.equal(Number(saveRows[0]?.count ?? 0), 0);
    assert.equal(secondUse.body.sourceTemplateId, templateId);

    const ownerUse = await request<FlightPlanResponse>(
      'POST',
      `/flight-plan-templates/${templateId}/use`,
      {
        batteryId: ownerAircraft.batteryId,
        name: 'M18 owner self-use',
        scheduledAt,
        userDroneId: ownerAircraft.droneId,
      },
      owner.accessToken,
    );
    assert.equal(ownerUse.status, 201);
    assert.equal(ownerUse.body.userDroneId, ownerAircraft.droneId);
    assert.equal(ownerUse.body.batteryId, ownerAircraft.batteryId);
    const ownerUseOwnership = await dataSource.query<readonly { owner_id: string }[]>(
      'SELECT owner_id FROM flight_plans WHERE id = ?',
      [ownerUse.body.id],
    );
    assert.equal(String(ownerUseOwnership[0]?.owner_id), owner.user.id);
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
    if (originalWorker === undefined) delete process.env.ANALYSIS_WORKER_ENABLED;
    else process.env.ANALYSIS_WORKER_ENABLED = originalWorker;
  }
}

function expectPoiRow(versionId: string) {
  return {
    poi_description: 'Quay toan canh theo thu tu tuyen bay.',
    poi_title: 'Hai dang Vung Tau',
    poi_type: 'VIDEO',
    version_id: versionId,
  } as const;
}

run()
  .then(() =>
    process.stdout.write('M18 personal library and M20 template POI verification passed.\n'),
  )
  .catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    process.exitCode = 1;
  });
