import 'reflect-metadata';

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Module } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { NestFactory } from '@nestjs/core';
import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { AccessTokenAuthGuard } from '../src/common/auth/access-token-auth.guard';
import { RolesGuard } from '../src/common/auth/roles.guard';
import { CorrelationIdMiddleware } from '../src/common/http/correlation-id.middleware';
import { ObservabilityModule } from '../src/common/observability.module';
import { SecurityRateLimitGuard } from '../src/common/rate-limit/security-rate-limit.guard';
import { SecurityRateLimitStore } from '../src/common/rate-limit/security-rate-limit.store';
import { environmentFilePaths, parseDatabaseEnvironment } from '../src/config/environment';
import { securityRateLimitConfig } from '../src/config/security-rate-limit.config';
import { createDatabaseOptions } from '../src/database/database.config';
import { AdminRestrictedZonesController } from '../src/modules/admin/admin-restricted-zones.controller';
import { AdminRestrictedZonesService } from '../src/modules/admin/admin-restricted-zones.service';
import { AdminSensitiveActionGuard } from '../src/modules/audit/admin-sensitive-action.guard';
import { AuditLogService } from '../src/modules/audit/audit-log.service';
import { InvalidAccessTokenException } from '../src/modules/auth/auth.exceptions';
import { RefreshSessionService } from '../src/modules/auth/services/refresh-session.service';
import { TokenService } from '../src/modules/auth/services/token.service';
import { AnalysisSegment } from '../src/modules/analyses/entities/analysis-segment.entity';
import { RestrictedZoneGeometryValidator } from '../src/modules/restricted-zones/restricted-zone-geometry-validator.service';
import { RestrictedZoneMapController } from '../src/modules/restricted-zones/restricted-zone-map.controller';
import { RestrictedZoneMapService } from '../src/modules/restricted-zones/restricted-zone-map.service';
import { RestrictedZoneSpatialQueryService } from '../src/modules/restricted-zones/restricted-zone-spatial-query.service';
import { User } from '../src/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '../src/modules/users/entities/user.enums';

for (const path of environmentFilePaths)
  loadEnvironmentFile({ path, override: false, quiet: true });
loadEnvironmentFile({
  path: resolve(__dirname, '../../../.env.docker'),
  override: false,
  quiet: true,
});

type Address = Readonly<{ port: number }>;
type JsonResponse = Readonly<{ body: Record<string, unknown>; status: number }>;
type CountRow = Readonly<{ count: string | number }>;
type IdRow = Readonly<{ id: string | number }>;

function count(value: unknown): number {
  assert.ok(Array.isArray(value) && value.length === 1);
  return Number((value[0] as CountRow).count);
}

function jsonRecord(value: unknown): Record<string, unknown> {
  const decoded = Buffer.isBuffer(value) ? value.toString('utf8') : value;
  if (typeof decoded === 'string') return JSON.parse(decoded) as Record<string, unknown>;
  assert.ok(typeof decoded === 'object' && decoded !== null && !Array.isArray(decoded));
  return decoded as Record<string, unknown>;
}

async function jsonRequest(
  baseUrl: string,
  token: string | null,
  path: string,
  init: RequestInit = {},
): Promise<JsonResponse> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
      'x-correlation-id': `m12-rz-${randomUUID()}`,
      ...init.headers,
    },
  });
  return { body: (await response.json()) as Record<string, unknown>, status: response.status };
}

async function run(): Promise<void> {
  const environment = parseDatabaseEnvironment(process.env);
  const database = `skyroute_m12_rz_${Date.now()}_${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const adminConnection = await createConnection({
    host: environment.DB_HOST,
    password: environment.DB_PASSWORD,
    port: environment.DB_PORT,
    user: environment.DB_USERNAME,
  });
  let created = false;
  let dataSource: DataSource | undefined;
  let app: INestApplication | undefined;
  try {
    await adminConnection.query(
      `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    created = true;
    dataSource = new DataSource(
      createDatabaseOptions({ ...process.env, DB_DATABASE: database, DB_LOGGING: 'false' }),
    );
    await dataSource.initialize();
    await dataSource.runMigrations();
    assert.equal(await dataSource.showMigrations(), false);
    const columns = await dataSource.query<
      ReadonlyArray<Readonly<{ Field: string; Type: string }>>
    >('SHOW COLUMNS FROM `restricted_zones`');
    assert.ok(
      columns.some((column) => column.Field === 'geometry_hash' && column.Type === 'char(64)'),
    );
    assert.ok(columns.some((column) => column.Field === 'published_at'));
    await dataSource.query(
      [
        'INSERT INTO `restricted_zones`',
        '(`source_name`,`source_zone_id`,`source_version`,`name`,`description`,`geometry`,`geometry_hash`,`geometry_summary`,`metadata_version`,`zone_type`,`severity`,`status`,`valid_from`,`valid_until`,`altitude_floor_m`,`altitude_ceiling_m`,`source_reference`,`source_license`,`source_issued_at`,`fetched_at`,`imported_at`,`archived_at`,`published_at`,`row_version`)',
        "VALUES ('M12 legacy verifier','legacy-multipolygon',1,'Legacy MultiPolygon detail',NULL,ST_GeomFromText(?,4326,'axis-order=long-lat'),?,?,'v1','WARNING','WARNING','ARCHIVED',CURRENT_TIMESTAMP(3),NULL,NULL,NULL,NULL,NULL,NULL,CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3),NULL,1)",
      ].join(' '),
      [
        'MULTIPOLYGON(((0 0,0.01 0,0.01 0.01,0 0.01,0 0)),((0.02 0.02,0.03 0.02,0.03 0.03,0.02 0.03,0.02 0.02)))',
        'f'.repeat(64),
        JSON.stringify({
          areaSquareMeters: 2_461_814.32,
          bbox: [0, 0, 0.03, 0.03],
          centroid: [0.015, 0.015],
          geometryHash: 'f'.repeat(64),
          polygonCount: 2,
          ringCount: 2,
          srid: 4326,
          type: 'MultiPolygon',
          validatorVersion: 'legacy-v1',
          vertexCount: 10,
        }),
      ],
    );
    const legacyRows = await dataSource.query<readonly IdRow[]>('SELECT LAST_INSERT_ID() AS id');
    const legacyZoneId = String(legacyRows[0]?.id);
    const summaries = await dataSource.query<
      readonly Readonly<{ geometry_summary: Record<string, unknown> | string }>[]
    >('SELECT `geometry_summary` FROM `restricted_zones` WHERE `id` = ?', [legacyZoneId]);
    const storedSummary = jsonRecord(summaries[0]?.geometry_summary);
    assert.deepEqual(storedSummary.bbox, [0, 0, 0.03, 0.03]);
    assert.equal(storedSummary?.polygonCount, 2);
    assert.equal(storedSummary?.vertexCount, 10);

    const repository = dataSource.getRepository(User);
    const [administrator, pilot] = await repository.save([
      repository.create({
        email: `admin-${randomUUID()}@example.test`,
        passwordHash: 'verifier-not-a-secret',
        displayName: 'Restricted Zone Admin',
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
        archivedAt: null,
      }),
      repository.create({
        email: `pilot-${randomUUID()}@example.test`,
        passwordHash: 'verifier-not-a-secret',
        displayName: 'Restricted Zone Pilot',
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
        archivedAt: null,
      }),
    ]);
    assert.ok(administrator && pilot);
    const tokenService = new TokenService({
      accessSecret: 'm12-restricted-zone-verifier-secret-32-chars',
      accessTtlSeconds: 900,
      refreshTtlSeconds: 3600,
    });
    const sessions = new Map([
      ['admin-session', { session: { id: 'admin-session' }, user: administrator }],
      ['user-session', { session: { id: 'user-session' }, user: pilot }],
    ]);
    const refreshSessions = {
      getAccessSession: (claims: Readonly<{ sessionId: string; userId: string }>) => {
        const value = sessions.get(claims.sessionId);
        if (!value || value.user.id !== claims.userId) throw new InvalidAccessTokenException();
        return Promise.resolve(value);
      },
    };

    @Module({
      imports: [ObservabilityModule],
      controllers: [AdminRestrictedZonesController, RestrictedZoneMapController],
      providers: [
        AdminRestrictedZonesService,
        RestrictedZoneGeometryValidator,
        RestrictedZoneMapService,
        RestrictedZoneSpatialQueryService,
        AuditLogService,
        AccessTokenAuthGuard,
        RolesGuard,
        AdminSensitiveActionGuard,
        { provide: SecurityRateLimitGuard, useValue: { canActivate: () => true } },
        {
          provide: SecurityRateLimitStore,
          useValue: {
            consume: () => Promise.resolve({ count: 1, retryAfterMs: 60_000 }),
          },
        },
        {
          provide: securityRateLimitConfig.KEY,
          useValue: {
            keyPrefix: 'm12-restricted-zone-verifier',
            policies: {
              RESTRICTED_ZONE_IMPORT: {
                errorCode: 'UPLOAD_RATE_LIMITED',
                limit: 100,
                ttlMs: 60_000,
              },
            },
          },
        },
        { provide: DataSource, useValue: dataSource },
        { provide: TokenService, useValue: tokenService },
        { provide: RefreshSessionService, useValue: refreshSessions },
        { provide: APP_GUARD, useExisting: AccessTokenAuthGuard },
        { provide: APP_GUARD, useExisting: RolesGuard },
        { provide: APP_GUARD, useExisting: AdminSensitiveActionGuard },
      ],
    })
    class VerifierModule {}

    app = await NestFactory.create(VerifierModule, { abortOnError: false, logger: false });
    const middleware = app.get(CorrelationIdMiddleware);
    app.use(middleware.use.bind(middleware));
    await app.listen(0, '127.0.0.1');
    const address = (
      app.getHttpServer() as unknown as { address(): Address | null | string }
    ).address();
    assert.ok(address && typeof address !== 'string');
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const adminToken = tokenService.issueAccessToken(administrator, 'admin-session').accessToken;
    const userToken = tokenService.issueAccessToken(pilot, 'user-session').accessToken;
    assert.equal((await jsonRequest(baseUrl, null, '/admin/restricted-zones')).status, 401);
    assert.equal((await jsonRequest(baseUrl, userToken, '/admin/restricted-zones')).status, 403);
    assert.equal(
      (await jsonRequest(baseUrl, userToken, `/admin/restricted-zones/${legacyZoneId}`)).status,
      403,
    );
    const legacyDetail = await jsonRequest(
      baseUrl,
      adminToken,
      `/admin/restricted-zones/${legacyZoneId}`,
    );
    assert.equal(legacyDetail.status, 200, JSON.stringify(legacyDetail.body));
    assert.equal((legacyDetail.body.geometry as Record<string, unknown>).type, 'MultiPolygon');
    assert.equal((legacyDetail.body.geometrySummary as Record<string, unknown>).polygonCount, 2);
    assert.equal(
      (await jsonRequest(baseUrl, adminToken, '/admin/restricted-zones/999999999999')).status,
      404,
    );
    for (const invalidId of ['abc', '0', '-1'])
      assert.equal(
        (await jsonRequest(baseUrl, adminToken, `/admin/restricted-zones/${invalidId}`)).status,
        400,
      );

    const geometryA = {
      type: 'Polygon',
      coordinates: [
        [
          [106.6, 10.7],
          [106.7, 10.7],
          [106.7, 10.8],
          [106.6, 10.8],
          [106.6, 10.7],
        ],
      ],
    };
    const baseInput = {
      name: 'Verifier airport boundary',
      code: 'VERIFY-RZ',
      version: 1,
      description: 'Verifier data',
      restrictionType: 'PROHIBITED',
      severity: 'CRITICAL',
      source: 'M12 verifier',
      sourceReference: null,
      effectiveFrom: '2026-01-01T00:00:00.000Z',
      effectiveTo: null,
      altitudeFloorM: 0,
      altitudeCeilingM: 120,
      geometry: geometryA,
    };
    const mapPath = `/restricted-zones/map?${new URLSearchParams({
      east: '106.8',
      effectiveAt: '2026-06-01T00:00:00.000Z',
      north: '10.9',
      south: '10.6',
      west: '106.5',
    }).toString()}`;
    assert.equal((await jsonRequest(baseUrl, null, mapPath)).status, 401);
    const draftResponse = await jsonRequest(baseUrl, adminToken, '/admin/restricted-zones', {
      method: 'POST',
      body: JSON.stringify(baseInput),
    });
    assert.equal(draftResponse.status, 201, JSON.stringify(draftResponse.body));
    const draft = draftResponse.body;
    assert.equal(draft.status, 'DRAFT');
    assert.match(String(draft.geometryHash), /^[a-f0-9]{64}$/);
    const draftId = String(draft.id);
    const draftMap = await jsonRequest(baseUrl, userToken, mapPath);
    assert.equal(draftMap.status, 200, JSON.stringify(draftMap.body));
    assert.deepEqual(draftMap.body.zones, []);
    assert.equal(
      count(
        await dataSource.query(
          "SELECT COUNT(*) AS count FROM restricted_zones WHERE status='DRAFT'",
        ),
      ),
      1,
    );

    const validPreview = await jsonRequest(
      baseUrl,
      adminToken,
      `/admin/restricted-zones/${draftId}/actions/preview`,
      { method: 'POST', body: JSON.stringify(baseInput) },
    );
    assert.equal(validPreview.status, 201, JSON.stringify(validPreview.body));
    assert.equal(validPreview.body.valid, true);
    assert.ok(typeof validPreview.body.summary === 'object' && validPreview.body.summary !== null);
    assert.equal(
      String((validPreview.body.summary as Record<string, unknown>).geometryHash),
      String(draft.geometryHash),
    );

    const invalidPreview = await jsonRequest(
      baseUrl,
      adminToken,
      `/admin/restricted-zones/${draftId}/actions/preview`,
      {
        method: 'POST',
        body: JSON.stringify({
          ...baseInput,
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [0, 0],
                [1, 1],
                [0, 1],
                [1, 0],
                [0, 0],
              ],
            ],
          },
        }),
      },
    );
    assert.equal(invalidPreview.status, 400);
    assert.equal(
      count(
        await dataSource.query(
          "SELECT COUNT(*) AS count FROM audit_logs WHERE action='RESTRICTED_ZONE_DRAFT_UPDATED'",
        ),
      ),
      0,
    );

    const updatedResponse = await jsonRequest(
      baseUrl,
      adminToken,
      `/admin/restricted-zones/${draftId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          ...baseInput,
          code: undefined,
          source: undefined,
          version: undefined,
          name: 'Updated verifier boundary',
          expectedUpdatedAt: draft.updatedAt,
        }),
      },
    );
    assert.equal(updatedResponse.status, 200, JSON.stringify(updatedResponse.body));
    const updated = updatedResponse.body;
    const publishResponse = await jsonRequest(
      baseUrl,
      adminToken,
      `/admin/restricted-zones/${draftId}/actions/publish`,
      {
        method: 'POST',
        body: JSON.stringify({
          expectedUpdatedAt: updated.updatedAt,
          expectedGeometryHash: updated.geometryHash,
        }),
      },
    );
    assert.equal(publishResponse.status, 201, JSON.stringify(publishResponse.body));
    const active = publishResponse.body;
    assert.equal(active.status, 'ACTIVE');
    const activeMap = await jsonRequest(baseUrl, userToken, mapPath);
    assert.equal(activeMap.status, 200, JSON.stringify(activeMap.body));
    assert.ok(Array.isArray(activeMap.body.zones));
    assert.equal(activeMap.body.zones.length, 1);
    const activeMapDataVersion = String(activeMap.body.dataVersion);
    assert.match(activeMapDataVersion, /^[a-f0-9]{64}$/);
    assert.equal(
      ((activeMap.body.zones[0] as Record<string, unknown>).source as Record<string, unknown>)
        .version,
      1,
    );

    const spatialQueries = new RestrictedZoneSpatialQueryService();
    const segment = Object.assign(new AnalysisSegment(), {
      id: '1',
      segmentIndex: 0,
      fromLatitude: '10.7500000',
      fromLongitude: '106.5500000',
      toLatitude: '10.7500000',
      toLongitude: '106.7500000',
    });
    const scheduledAt = new Date('2026-06-01T00:00:00.000Z');
    const versionAEvaluations = await spatialQueries.evaluateSegments(
      dataSource.manager,
      scheduledAt,
      [segment],
      0,
    );
    assert.equal(versionAEvaluations.length, 1);
    assert.equal(versionAEvaluations[0]?.zone.sourceVersion, 1);
    assert.equal(versionAEvaluations[0]?.zone.id, draftId);
    const historicalZoneReference = {
      geometryHash: versionAEvaluations[0]?.zone.geometryHash,
      id: versionAEvaluations[0]?.zone.id,
      sourceVersion: versionAEvaluations[0]?.zone.sourceVersion,
    };

    const versionResponse = await jsonRequest(
      baseUrl,
      adminToken,
      `/admin/restricted-zones/${draftId}/actions/create-version`,
      { method: 'POST', body: JSON.stringify({ expectedUpdatedAt: active.updatedAt, version: 2 }) },
    );
    assert.equal(versionResponse.status, 201, JSON.stringify(versionResponse.body));
    const version = versionResponse.body;
    assert.equal(version.status, 'DRAFT');
    assert.equal(String(version.geometryHash), String(active.geometryHash));
    assert.equal(
      count(
        await dataSource.query(
          'SELECT COUNT(*) AS count FROM restricted_zones WHERE id=? AND geometry_hash=?',
          [draftId, active.geometryHash],
        ),
      ),
      1,
    );

    const draftVersionEvaluations = await spatialQueries.evaluateSegments(
      dataSource.manager,
      scheduledAt,
      [segment],
      0,
    );
    assert.equal(draftVersionEvaluations[0]?.zone.sourceVersion, 1);
    const draftVersionMap = await jsonRequest(baseUrl, userToken, mapPath);
    assert.ok(Array.isArray(draftVersionMap.body.zones));
    assert.equal(
      ((draftVersionMap.body.zones[0] as Record<string, unknown>).source as Record<string, unknown>)
        .version,
      1,
    );

    const geometryB = {
      type: 'Polygon',
      coordinates: [
        [
          [106.61, 10.71],
          [106.71, 10.71],
          [106.71, 10.81],
          [106.61, 10.81],
          [106.61, 10.71],
        ],
      ],
    };
    const updatedVersionResponse = await jsonRequest(
      baseUrl,
      adminToken,
      `/admin/restricted-zones/${String(version.id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          ...baseInput,
          code: undefined,
          source: undefined,
          version: undefined,
          name: 'Verifier airport boundary version B',
          geometry: geometryB,
          expectedUpdatedAt: version.updatedAt,
        }),
      },
    );
    assert.equal(updatedVersionResponse.status, 200, JSON.stringify(updatedVersionResponse.body));
    assert.notEqual(String(updatedVersionResponse.body.geometryHash), String(active.geometryHash));
    const publishedVersionResponse = await jsonRequest(
      baseUrl,
      adminToken,
      `/admin/restricted-zones/${String(version.id)}/actions/publish`,
      {
        method: 'POST',
        body: JSON.stringify({
          expectedUpdatedAt: updatedVersionResponse.body.updatedAt,
          expectedGeometryHash: updatedVersionResponse.body.geometryHash,
        }),
      },
    );
    assert.equal(
      publishedVersionResponse.status,
      201,
      JSON.stringify(publishedVersionResponse.body),
    );
    const versionBEvaluations = await spatialQueries.evaluateSegments(
      dataSource.manager,
      scheduledAt,
      [segment],
      0,
    );
    assert.equal(versionBEvaluations.length, 1);
    assert.equal(versionBEvaluations[0]?.zone.sourceVersion, 2);
    assert.equal(versionBEvaluations[0]?.zone.id, String(version.id));
    const versionBMap = await jsonRequest(baseUrl, userToken, mapPath);
    assert.equal(versionBMap.status, 200, JSON.stringify(versionBMap.body));
    assert.ok(Array.isArray(versionBMap.body.zones));
    assert.equal(versionBMap.body.zones.length, 1);
    assert.notEqual(String(versionBMap.body.dataVersion), activeMapDataVersion);
    assert.equal(
      ((versionBMap.body.zones[0] as Record<string, unknown>).source as Record<string, unknown>)
        .version,
      2,
    );
    assert.deepEqual(historicalZoneReference, {
      geometryHash: active.geometryHash,
      id: draftId,
      sourceVersion: 1,
    });

    const importGeoJson = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {
            name: 'Imported verifier zone',
            code: 'VERIFY-IMPORT',
            version: 1,
            restrictionType: 'WARNING',
            severity: 'WARNING',
            source: 'Verifier import',
            effectiveFrom: '2026-01-01T00:00:00.000Z',
          },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [106.8, 10.7],
                [106.9, 10.7],
                [106.9, 10.8],
                [106.8, 10.8],
                [106.8, 10.7],
              ],
            ],
          },
        },
      ],
    };
    const malformedImport = await jsonRequest(
      baseUrl,
      adminToken,
      '/admin/restricted-zones/import/preview',
      { method: 'POST', body: '{' },
    );
    assert.equal(malformedImport.status, 400);
    const selfIntersectingImport = await jsonRequest(
      baseUrl,
      adminToken,
      '/admin/restricted-zones/import/preview',
      {
        method: 'POST',
        body: JSON.stringify({
          geoJson: {
            type: 'Feature',
            properties: {
              name: 'Invalid verifier zone',
              code: 'VERIFY-INVALID',
              version: 1,
              restrictionType: 'PROHIBITED',
              severity: 'CRITICAL',
              effectiveFrom: '2026-01-01T00:00:00.000Z',
            },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [0, 0],
                  [1, 1],
                  [0, 1],
                  [1, 0],
                  [0, 0],
                ],
              ],
            },
          },
        }),
      },
    );
    assert.equal(selfIntersectingImport.status, 201);
    assert.equal(selfIntersectingImport.body.importable, false);
    assert.match(String(selfIntersectingImport.body.previewHash), /^[a-f0-9]{64}$/);
    const rejectedInvalidImport = await jsonRequest(
      baseUrl,
      adminToken,
      '/admin/restricted-zones/import',
      {
        method: 'POST',
        body: JSON.stringify({
          geoJson: {
            type: 'Feature',
            properties: {
              name: 'Invalid verifier zone',
              code: 'VERIFY-INVALID',
              version: 1,
              restrictionType: 'PROHIBITED',
              severity: 'CRITICAL',
              effectiveFrom: '2026-01-01T00:00:00.000Z',
            },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [0, 0],
                  [1, 1],
                  [0, 1],
                  [1, 0],
                  [0, 0],
                ],
              ],
            },
          },
          previewHash: selfIntersectingImport.body.previewHash,
        }),
      },
    );
    assert.equal(rejectedInvalidImport.status, 400);
    const oversizedImport = await jsonRequest(
      baseUrl,
      adminToken,
      '/admin/restricted-zones/import/preview',
      {
        method: 'POST',
        body: JSON.stringify({ geoJson: { description: 'x'.repeat(3 * 1024 * 1024) } }),
      },
    );
    assert.equal(oversizedImport.status, 413);
    const importPreview = await jsonRequest(
      baseUrl,
      adminToken,
      '/admin/restricted-zones/import/preview',
      { method: 'POST', body: JSON.stringify({ geoJson: importGeoJson }) },
    );
    assert.equal(importPreview.status, 201, JSON.stringify(importPreview.body));
    assert.equal(
      count(
        await dataSource.query(
          "SELECT COUNT(*) AS count FROM restricted_zones WHERE source_zone_id='VERIFY-IMPORT'",
        ),
      ),
      0,
    );
    const changedImport = structuredClone(importGeoJson);
    changedImport.features[0].properties.name = 'Changed after preview';
    const changedImportResponse = await jsonRequest(
      baseUrl,
      adminToken,
      '/admin/restricted-zones/import',
      {
        method: 'POST',
        body: JSON.stringify({
          geoJson: changedImport,
          previewHash: importPreview.body.previewHash,
        }),
      },
    );
    assert.equal(changedImportResponse.status, 409);
    const imported = await jsonRequest(baseUrl, adminToken, '/admin/restricted-zones/import', {
      method: 'POST',
      body: JSON.stringify({ geoJson: importGeoJson, previewHash: importPreview.body.previewHash }),
    });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    assert.equal(
      count(
        await dataSource.query(
          "SELECT COUNT(*) AS count FROM restricted_zones WHERE source_zone_id='VERIFY-IMPORT' AND status='DRAFT'",
        ),
      ),
      1,
    );

    await dataSource.query(
      "CREATE TRIGGER m12_rz_force_audit_failure BEFORE INSERT ON audit_logs FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='forced audit failure'",
    );
    const rollbackVersion = await jsonRequest(
      baseUrl,
      adminToken,
      `/admin/restricted-zones/${draftId}/actions/create-version`,
      { method: 'POST', body: JSON.stringify({ expectedUpdatedAt: active.updatedAt, version: 9 }) },
    );
    assert.equal(rollbackVersion.status, 503);
    await dataSource.query('DROP TRIGGER m12_rz_force_audit_failure');
    assert.equal(
      count(
        await dataSource.query(
          "SELECT COUNT(*) AS count FROM restricted_zones WHERE source_zone_id='VERIFY-RZ' AND source_version=9",
        ),
      ),
      0,
    );

    const archiveResponse = await jsonRequest(
      baseUrl,
      adminToken,
      `/admin/restricted-zones/${draftId}/actions/archive`,
      { method: 'POST', body: JSON.stringify({ expectedUpdatedAt: active.updatedAt }) },
    );
    assert.equal(archiveResponse.status, 201, JSON.stringify(archiveResponse.body));
    assert.equal(archiveResponse.body.status, 'ARCHIVED');
    assert.equal(
      count(
        await dataSource.query(
          "SELECT COUNT(*) AS count FROM restricted_zones WHERE id=? AND status='ARCHIVED' AND geometry_hash=?",
          [draftId, active.geometryHash],
        ),
      ),
      1,
    );
    const postArchiveEvaluations = await spatialQueries.evaluateSegments(
      dataSource.manager,
      scheduledAt,
      [segment],
      0,
    );
    assert.equal(postArchiveEvaluations.length, 1);
    assert.equal(postArchiveEvaluations[0]?.zone.sourceVersion, 2);
    assert.equal(postArchiveEvaluations[0]?.zone.id, String(version.id));
    const postHistoricalArchiveMap = await jsonRequest(baseUrl, userToken, mapPath);
    assert.ok(Array.isArray(postHistoricalArchiveMap.body.zones));
    assert.equal(postHistoricalArchiveMap.body.zones.length, 1);
    const archiveActiveVersion = await jsonRequest(
      baseUrl,
      adminToken,
      `/admin/restricted-zones/${String(version.id)}/actions/archive`,
      {
        method: 'POST',
        body: JSON.stringify({ expectedUpdatedAt: publishedVersionResponse.body.updatedAt }),
      },
    );
    assert.equal(archiveActiveVersion.status, 201, JSON.stringify(archiveActiveVersion.body));
    const archivedMap = await jsonRequest(baseUrl, userToken, mapPath);
    assert.equal(archivedMap.status, 200, JSON.stringify(archivedMap.body));
    assert.deepEqual(archivedMap.body.zones, []);
    assert.deepEqual(
      await spatialQueries.evaluateSegments(dataSource.manager, scheduledAt, [segment], 0),
      [],
    );
    assert.deepEqual(historicalZoneReference, {
      geometryHash: active.geometryHash,
      id: draftId,
      sourceVersion: 1,
    });
    assert.equal(
      count(
        await dataSource.query(
          "SELECT COUNT(*) AS count FROM audit_logs WHERE action IN ('RESTRICTED_ZONE_DRAFT_CREATED','RESTRICTED_ZONE_DRAFT_UPDATED','RESTRICTED_ZONE_PUBLISHED','RESTRICTED_ZONE_VERSION_CREATED','RESTRICTED_ZONE_ARCHIVED','RESTRICTED_ZONE_IMPORTED')",
        ),
      ),
      9,
    );
    const auditText = JSON.stringify(
      await dataSource.query('SELECT before_snapshot,after_snapshot FROM audit_logs'),
    );
    assert.equal(auditText.includes('"coordinates"'), false);
    process.stdout.write('M12 restricted zone administration verification passed.\n');
  } finally {
    if (app) await app.close();
    if (dataSource?.isInitialized) await dataSource.destroy();
    if (created) await adminConnection.query(`DROP DATABASE \`${database}\``);
    await adminConnection.end();
  }
}

void run().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
  );
  process.exitCode = 1;
});
