import assert from 'node:assert/strict';

import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { AnalysisSegment } from '../src/modules/analyses/entities/analysis-segment.entity';
import { AnalysisSegmentType } from '../src/modules/analyses/entities/analysis.enums';
import { FlightAnalysis } from '../src/modules/analyses/entities/flight-analysis.entity';
import { RiskFinding } from '../src/modules/analyses/entities/risk-finding.entity';
import { RestrictedZoneAnalysisReadService } from '../src/modules/analyses/restricted-zone-analysis-read.service';
import {
  RestrictedZoneAnalysisError,
  RestrictedZoneAnalysisProviderService,
} from '../src/modules/analyses/restricted-zone-analysis-provider.service';
import { RestrictedZoneType } from '../src/modules/restricted-zones/entities/restricted-zone.enums';
import { RestrictedZoneSpatialQueryService } from '../src/modules/restricted-zones/restricted-zone-spatial-query.service';
import {
  restrictedZoneSeeds,
  seedRestrictedZones,
} from '../src/modules/restricted-zones/restricted-zone.seed';
import { RestrictedZoneImportService } from '../src/modules/restricted-zones/restricted-zone-import.service';
import { UserRole } from '../src/modules/users/entities/user.enums';

type SqlRow = Readonly<Record<string, unknown>>;

const scheduledAt = new Date('2031-05-01T10:30:00.000Z');

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

function rows(value: unknown): readonly SqlRow[] {
  if (!Array.isArray(value) || !value.every((row) => typeof row === 'object' && row !== null)) {
    throw new Error('Expected SQL rows.');
  }

  return value as readonly SqlRow[];
}

function id(value: unknown): string {
  const result =
    typeof value === 'object' && value !== null
      ? (value as Readonly<Record<string, unknown>>).insertId
      : undefined;
  if (typeof result !== 'number' && typeof result !== 'string')
    throw new Error('Expected insert id.');

  return String(result);
}

async function createAnalysis(dataSource: DataSource, index: number): Promise<FlightAnalysis> {
  const userId = id(
    await dataSource.query(
      "INSERT INTO `users` (`email`, `password_hash`, `display_name`) VALUES (?, 'verifier', ?)",
      [`m6-analysis-${index}@example.test`, `M6 analysis ${index}`],
    ),
  );
  const droneId = id(
    await dataSource.query(
      [
        'INSERT INTO `user_drones` (`owner_id`, `display_name`, `is_custom_configuration`, `custom_specs`)',
        "VALUES (?, ?, TRUE, JSON_OBJECT('cruiseSpeedMps', 8))",
      ].join(' '),
      [userId, `M6 drone ${index}`],
    ),
  );
  const batteryId = id(
    await dataSource.query(
      'INSERT INTO `batteries` (`user_drone_id`, `name`, `capacity`) VALUES (?, ?, 5000)',
      [droneId, `M6 battery ${index}`],
    ),
  );
  const planId = id(
    await dataSource.query(
      [
        'INSERT INTO `flight_plans` (`owner_id`, `user_drone_id`, `battery_id`, `name`, `scheduled_at`)',
        'VALUES (?, ?, ?, ?, ?)',
      ].join(' '),
      [userId, droneId, batteryId, `M6 plan ${index}`, scheduledAt],
    ),
  );
  const inputSnapshot = JSON.stringify({ route: { scheduledAt: scheduledAt.toISOString() } });
  const analysisId = id(
    await dataSource.query(
      [
        'INSERT INTO `flight_analyses` (',
        '`flight_plan_id`, `status`, `route_version`, `input_hash`, `idempotency_key`,',
        '`job_contract_version`, `rule_version`, `route_calculation_version`, `input_snapshot`,',
        '`progress_percent`, `progress_stage`, `queued_at`',
        ") VALUES (?, 'RUNNING', 1, ?, ?, 'mvp-v1', 'mvp-unassigned', 'mvp-v1', ?, 65, 'RESTRICTED_ZONE_ANALYSIS', ?)",
      ].join(' '),
      [
        planId,
        'a'.repeat(64),
        `${String(index % 10)}${'b'.repeat(63)}`,
        inputSnapshot,
        scheduledAt,
      ],
    ),
  );

  await dataSource.query(
    [
      'INSERT INTO `analysis_segments` (',
      '`flight_analysis_id`, `segment_index`, `type`, `from_waypoint_type`, `from_waypoint_order`,',
      '`from_latitude`, `from_longitude`, `from_altitude_meters`, `to_waypoint_type`, `to_waypoint_order`,',
      '`to_latitude`, `to_longitude`, `to_altitude_meters`, `distance_meters`, `speed_mps`,',
      '`speed_source`, `travel_seconds`, `cumulative_distance_meters`, `cumulative_elapsed_seconds`',
      ") VALUES (?, 0, 'OUTBOUND', 'HOME', 0, 10.7635, 106.6595, 30, 'WAYPOINT', 1, 10.7635, 106.6625, 30, 330, 8, 'VERIFIER', 42, 330, 42),",
      "(?, 1, 'RETURN_HOME', 'WAYPOINT', 1, 10.7715, 106.6695, 30, 'HOME', 0, 10.7635, 106.6595, 30, 1500, 8, 'VERIFIER', 188, 1830, 230)",
    ].join(' '),
    [analysisId, analysisId],
  );

  return dataSource.getRepository(FlightAnalysis).findOneByOrFail({ id: analysisId });
}

async function run(): Promise<void> {
  const database = `skyroute_m6_analysis_${process.pid}_${Date.now()}`;
  assert.match(database, /^skyroute_m6_analysis_\d+_\d+$/);
  const options = createDatabaseOptions(process.env);
  const administrator = await createConnection({
    host: options.host,
    password: options.password,
    port: options.port,
    user: options.username,
  });
  let dataSource: DataSource | undefined;
  let databaseCreated = false;

  try {
    await administrator.query(
      `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    databaseCreated = true;
    dataSource = new DataSource(createDatabaseOptions({ ...process.env, DB_DATABASE: database }));
    await dataSource.initialize();
    await dataSource.runMigrations();
    assert.equal(await dataSource.showMigrations(), false);

    const importer = new RestrictedZoneImportService(dataSource);
    await seedRestrictedZones(importer);
    const analysis = await createAnalysis(dataSource, 1);
    const spatialQueries = new RestrictedZoneSpatialQueryService();
    const mapBounds = { east: 106.7, north: 10.82, south: 10.74, west: 106.64 };
    const plannerMapZones = await spatialQueries.findMapZones(
      dataSource.manager,
      scheduledAt,
      mapBounds,
    );
    assert.ok(plannerMapZones.length > 0, 'expected active zones in the planner viewport');
    assert.ok(plannerMapZones.every((zone) => zone.geometry.type === 'MultiPolygon'));
    assert.ok(
      plannerMapZones.every(
        (zone) => zone.validity.from <= scheduledAt.toISOString() && zone.validity.until === null,
      ),
    );
    const provider = new RestrictedZoneAnalysisProviderService(dataSource, spatialQueries, {
      warningDistanceMeters: 100,
    });
    const summary = await provider.analyze(analysis);
    assert.ok(summary.candidateCount > 0, 'expected restricted-zone candidates');
    assert.ok(summary.intersectedCount > 0, 'expected restricted-zone intersections');
    assert.ok(summary.providerSnapshotCount > 0, 'expected restricted-zone provider snapshots');

    const findings = await dataSource.getRepository(RiskFinding).find({
      order: { id: 'ASC' },
      where: { flightAnalysisId: analysis.id },
    });
    assert.ok(
      findings.some(
        (finding) =>
          finding.code === 'RESTRICTED_ZONE_INTERSECTION_PROHIBITED' && finding.isBlocker,
      ),
      'expected a prohibited-zone blocker finding',
    );
    const segmentsById = new Map(
      (
        await dataSource.getRepository(AnalysisSegment).find({
          where: { flightAnalysisId: analysis.id },
        })
      ).map((segment) => [segment.id, segment]),
    );
    assert.ok(
      findings.some(
        (finding) =>
          finding.code === 'RESTRICTED_ZONE_INTERSECTION_WARNING' &&
          !finding.isBlocker &&
          segmentsById.get(finding.analysisSegmentId ?? '')?.type ===
            AnalysisSegmentType.RETURN_HOME,
      ),
      'expected a warning-zone finding on the Return Home segment',
    );
    assert.ok(
      findings.some(
        (finding) =>
          finding.analysisSegmentId !== null &&
          finding.restrictedZoneId !== null &&
          finding.location !== null &&
          finding.findingKey !== null,
      ),
    );
    assert.ok(findings.every((finding) => finding.sourceMetadata?.restrictedZone !== undefined));
    assert.equal(
      Number(
        rows(
          await dataSource.query(
            'SELECT COUNT(*) AS `count` FROM `risk_findings` WHERE `flight_analysis_id` = ?',
            [analysis.id],
          ),
        )[0]?.count,
      ),
      findings.length,
    );

    const ownerId = String(
      rows(
        await dataSource.query('SELECT `owner_id` FROM `flight_plans` WHERE `id` = ?', [
          analysis.flightPlanId,
        ]),
      )[0]?.owner_id,
    );
    const zoneReadService = new RestrictedZoneAnalysisReadService(dataSource);
    const zoneResponse = await zoneReadService.getOwned(
      { role: UserRole.USER, sessionId: 'm6-verifier-owner', userId: ownerId },
      analysis.id,
    );
    assert.equal(zoneResponse.analysisId, analysis.id);
    assert.equal(zoneResponse.provider.state, 'AVAILABLE');
    assert.ok(zoneResponse.zones.length > 0);
    assert.ok(zoneResponse.zones.every((zone) => zone.geometry.type === 'MultiPolygon'));
    const plannerMapZoneIds = new Set(plannerMapZones.map((zone) => zone.id));
    assert.ok(
      zoneResponse.zones.every((zone) =>
        plannerMapZoneIds.has(`${zone.source.name}:${zone.source.zoneId}:${zone.source.version}`),
      ),
      'expected analysis zones to come from the same active map-zone set',
    );
    assert.ok(!JSON.stringify(zoneResponse).includes('MULTIPOLYGON'));
    await assert.rejects(
      zoneReadService.getOwned(
        { role: UserRole.USER, sessionId: 'm6-verifier-other', userId: '99999999' },
        analysis.id,
      ),
    );

    const repeated = await provider.analyze(analysis);
    assert.equal(repeated.providerSnapshotCount, summary.providerSnapshotCount);
    assert.equal(
      Number(
        rows(
          await dataSource.query(
            'SELECT COUNT(*) AS `count` FROM `risk_findings` WHERE `flight_analysis_id` = ?',
            [analysis.id],
          ),
        )[0]?.count,
      ),
      findings.length,
    );

    const spatialRows = rows(
      await dataSource.query(
        [
          "SELECT `source_zone_id`, ST_Intersects(ST_GeomFromText('LINESTRING(106.6662 10.7675, 106.6678 10.7675)', 4326, 'axis-order=long-lat'), `geometry`) AS `hole_intersects`,",
          "ST_Intersects(ST_GeomFromText('LINESTRING(106.6825 10.7685, 106.6845 10.7685)', 4326, 'axis-order=long-lat'), `geometry`) AS `multipolygon_intersects`,",
          "ST_Distance(ST_GeomFromText('LINESTRING(106.6588 10.7635, 106.6594 10.7635)', 4326, 'axis-order=long-lat'), `geometry`, 'metre') AS `distance_meters`",
          'FROM `restricted_zones`',
          "WHERE `source_zone_id` IN ('demo-warning-zone-b', 'demo-multipolygon-zone-e', 'demo-prohibited-zone-a')",
          'ORDER BY `source_zone_id`',
        ].join(' '),
      ),
    );
    const spatialByZone = new Map(spatialRows.map((row) => [String(row.source_zone_id), row]));
    assert.equal(Number(spatialByZone.get('demo-warning-zone-b')?.hole_intersects), 0);
    assert.equal(Number(spatialByZone.get('demo-multipolygon-zone-e')?.multipolygon_intersects), 1);
    assert.ok(Number(spatialByZone.get('demo-prohibited-zone-a')?.distance_meters) > 0);

    const segments = await dataSource.getRepository(AnalysisSegment).find({
      order: { segmentIndex: 'ASC' },
      where: { flightAnalysisId: analysis.id },
    });
    const nearSegment = {
      ...segments[0],
      fromLatitude: '10.7635',
      fromLongitude: '106.6588',
      id: 'near-segment',
      toLatitude: '10.7635',
      toLongitude: '106.6594',
    };
    const nearEvaluation = await spatialQueries.evaluateSegments(
      dataSource.manager,
      scheduledAt,
      [nearSegment],
      100,
    );
    const nearProhibited = nearEvaluation.find(
      (evaluation) =>
        evaluation.zone.zoneType === RestrictedZoneType.PROHIBITED && evaluation.kind === 'NEAR',
    );
    assert.ok(nearProhibited !== undefined);
    assert.ok(nearProhibited.distanceMeters > 0 && nearProhibited.distanceMeters <= 100);

    const activeAtStart = await spatialQueries.evaluateSegments(
      dataSource.manager,
      new Date('2020-01-01T00:00:00.000Z'),
      segments,
      2_000,
    );
    assert.ok(
      activeAtStart.some((evaluation) => evaluation.zone.sourceZoneId === 'demo-expired-zone-c'),
    );
    assert.ok(
      activeAtStart.every((evaluation) => evaluation.zone.sourceZoneId !== 'demo-future-zone-d'),
    );
    const mapAtStart = await spatialQueries.findMapZones(
      dataSource.manager,
      new Date('2020-01-01T00:00:00.000Z'),
      mapBounds,
    );
    assert.ok(mapAtStart.some((zone) => zone.source.zoneId === 'demo-expired-zone-c'));
    assert.ok(mapAtStart.every((zone) => zone.source.zoneId !== 'demo-future-zone-d'));
    const activeAtEnd = await spatialQueries.evaluateSegments(
      dataSource.manager,
      new Date('2021-01-01T00:00:00.000Z'),
      segments,
      2_000,
    );
    assert.ok(
      activeAtEnd.every((evaluation) => evaluation.zone.sourceZoneId !== 'demo-expired-zone-c'),
    );
    const mapAtEnd = await spatialQueries.findMapZones(
      dataSource.manager,
      new Date('2021-01-01T00:00:00.000Z'),
      mapBounds,
    );
    assert.ok(mapAtEnd.every((zone) => zone.source.zoneId !== 'demo-expired-zone-c'));

    const rollbackAnalysis = await createAnalysis(dataSource, 2);
    await dataSource.query(`
      CREATE TRIGGER \`m6_restricted_zone_finding_failure\`
      BEFORE INSERT ON \`risk_findings\`
      FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Verifier persistence failure'
    `);
    try {
      await assert.rejects(
        provider.analyze(rollbackAnalysis),
        (error: unknown) =>
          error instanceof RestrictedZoneAnalysisError &&
          error.code === 'RESTRICTED_ZONE_ANALYSIS_FAILED' &&
          error.retryable,
      );
      assert.equal(
        Number(
          rows(
            await dataSource.query(
              'SELECT COUNT(*) AS `count` FROM `analysis_provider_snapshots` WHERE `flight_analysis_id` = ?',
              [rollbackAnalysis.id],
            ),
          )[0]?.count,
        ),
        0,
      );
    } finally {
      await dataSource.query('DROP TRIGGER IF EXISTS `m6_restricted_zone_finding_failure`');
    }

    await importer.importBatch([
      {
        ...restrictedZoneSeeds[0],
        geometry: {
          coordinates: [
            [
              [106.7, 10.8],
              [106.701, 10.8],
              [106.701, 10.801],
              [106.7, 10.801],
              [106.7, 10.8],
            ],
          ],
          type: 'Polygon',
        },
        name: 'SkyRoute Demo Prohibited Zone A version 2',
        sourceVersion: 2,
      },
    ]);
    const versionedEvaluations = await spatialQueries.evaluateSegments(
      dataSource.manager,
      scheduledAt,
      segments,
      20_000,
    );
    const prohibitedVersions = versionedEvaluations.filter(
      (evaluation) => evaluation.zone.sourceZoneId === 'demo-prohibited-zone-a',
    );
    assert.ok(prohibitedVersions.length > 0, 'expected the latest zone version in candidates');
    assert.ok(prohibitedVersions.every((evaluation) => evaluation.zone.sourceVersion === 2));
    const versionedMapZones = await spatialQueries.findMapZones(
      dataSource.manager,
      scheduledAt,
      mapBounds,
    );
    const prohibitedMapVersions = versionedMapZones.filter(
      (zone) => zone.source.zoneId === 'demo-prohibited-zone-a',
    );
    assert.equal(prohibitedMapVersions.length, 1);
    assert.equal(prohibitedMapVersions[0]?.source.version, 2);
    const historicalZoneResponse = await zoneReadService.getOwned(
      { role: UserRole.USER, sessionId: 'm6-verifier-owner', userId: ownerId },
      analysis.id,
    );
    assert.equal(
      historicalZoneResponse.zones.find((zone) => zone.source.zoneId === 'demo-prohibited-zone-a')
        ?.source.version,
      1,
    );
  } finally {
    if (dataSource?.isInitialized) await dataSource.destroy();
    if (databaseCreated) await administrator.query(`DROP DATABASE \`${database}\``);
    await administrator.end();
  }
}

void run()
  .then(() => process.stdout.write('M6 restricted-zone analysis verification passed.\n'))
  .catch((error: unknown) => {
    const cause = error instanceof Error ? error.cause : undefined;
    process.stderr.write(
      `${error instanceof Error ? (error.stack ?? error.message) : String(error)}${
        cause instanceof Error ? `: ${cause.message}` : ''
      }\n`,
    );
    process.exitCode = 1;
  });
