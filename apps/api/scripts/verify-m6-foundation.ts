import assert from 'node:assert/strict';

import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import {
  RestrictedZoneImportError,
  RestrictedZoneImportService,
  type RestrictedZoneImportRecord,
} from '../src/modules/restricted-zones/restricted-zone-import.service';
import {
  restrictedZoneSeeds,
  seedRestrictedZones,
} from '../src/modules/restricted-zones/restricted-zone.seed';

type DatabaseRow = Readonly<Record<string, unknown>>;

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

function asRows(value: unknown): readonly DatabaseRow[] {
  if (!Array.isArray(value) || !value.every((row) => typeof row === 'object' && row !== null)) {
    throw new Error('Expected database rows');
  }

  return value as readonly DatabaseRow[];
}

function numberValue(row: DatabaseRow, key: string): number {
  const value = Number(row[key]);

  if (!Number.isFinite(value)) throw new Error(`Expected finite ${key}`);
  return value;
}

function stringValue(row: DatabaseRow, key: string): string {
  const value = row[key];

  if (typeof value !== 'string') throw new Error(`Expected ${key}`);
  return value;
}

async function insertGeometryProbe(
  dataSource: DataSource,
  sourceZoneId: string,
  geometryExpression: string,
): Promise<void> {
  await dataSource.query(
    [
      'INSERT INTO `restricted_zones` (',
      '`source_name`, `source_zone_id`, `source_version`, `name`, `geometry`,',
      '`zone_type`, `severity`, `status`, `valid_from`, `fetched_at`, `imported_at`',
      `) VALUES ('SkyRoute Verifier', '${sourceZoneId}', 1, 'Verifier probe',`,
      `${geometryExpression}, 'WARNING', 'INFO', 'ACTIVE',`,
      "'2020-01-01 00:00:00.000', '2026-01-01 00:00:00.000', '2026-01-01 00:00:00.000')",
    ].join(' '),
  );
}

async function run(): Promise<void> {
  const database = `skyroute_m6_${process.pid}_${Date.now()}`;
  assert.match(database, /^skyroute_m6_\d+_\d+$/);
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
    assert.deepEqual(await seedRestrictedZones(importer), {
      inserted: restrictedZoneSeeds.length,
      skipped: 0,
    });
    assert.deepEqual(await seedRestrictedZones(importer), {
      inserted: 0,
      skipped: restrictedZoneSeeds.length,
    });

    const tableRows = asRows(await dataSource.query('SHOW CREATE TABLE `restricted_zones`'));
    const table = stringValue(tableRows[0] ?? {}, 'Create Table');
    assert.match(table, /MULTIPOLYGON/i);
    assert.match(table, /SRID 4326/i);
    assert.match(table, /`geometry` multipolygon NOT NULL/i);
    assert.match(table, /ENGINE=InnoDB/i);
    assert.match(table, /utf8mb4_0900_ai_ci/i);
    assert.match(table, /chk_restricted_zones_validity/i);
    assert.match(table, /chk_restricted_zones_archive_status/i);

    const indexRows = asRows(
      await dataSource.query(
        "SHOW INDEX FROM `restricted_zones` WHERE Key_name = 'idx_restricted_zones_geometry'",
      ),
    );
    assert.ok(indexRows.length > 0);
    assert.equal(stringValue(indexRows[0] ?? {}, 'Index_type').toUpperCase(), 'SPATIAL');

    const geometryRows = asRows(
      await dataSource.query(
        [
          'SELECT `source_zone_id`, ST_SRID(`geometry`) AS `geometry_srid`,',
          'ST_GeometryType(`geometry`) AS `geometry_type`,',
          'ST_IsValid(`geometry`) AS `geometry_is_valid`,',
          "ST_AsText(`geometry`, 'axis-order=long-lat') AS `geometry_wkt`",
          'FROM `restricted_zones`',
          "WHERE `source_zone_id` = 'demo-prohibited-zone-a'",
        ].join(' '),
      ),
    );
    const geometry = geometryRows[0];
    if (geometry === undefined) throw new Error('Expected prohibited demo zone');
    assert.equal(numberValue(geometry, 'geometry_srid'), 4326);
    assert.match(stringValue(geometry, 'geometry_type'), /MULTIPOLYGON/i);
    assert.equal(numberValue(geometry, 'geometry_is_valid'), 1);
    assert.match(stringValue(geometry, 'geometry_wkt'), /106\.6601 10\.7625/);

    const fixtureRows = asRows(
      await dataSource.query(
        [
          'SELECT `source_zone_id`,',
          "DATE_FORMAT(`valid_from`, '%Y-%m-%d') AS `valid_from_utc`,",
          "DATE_FORMAT(`valid_until`, '%Y-%m-%d') AS `valid_until_utc`,",
          '`zone_type`, `severity`, `status`',
          'FROM `restricted_zones` ORDER BY `source_zone_id`',
        ].join(' '),
      ),
    );
    assert.equal(fixtureRows.length, restrictedZoneSeeds.length);
    assert.ok(
      fixtureRows.some(
        (row) =>
          row.source_zone_id === 'demo-expired-zone-c' &&
          stringValue(row, 'valid_until_utc') === '2021-01-01',
      ),
    );
    assert.ok(
      fixtureRows.some(
        (row) =>
          row.source_zone_id === 'demo-future-zone-d' &&
          stringValue(row, 'valid_from_utc') === '2099-01-01',
      ),
    );
    assert.ok(
      fixtureRows.some(
        (row) => row.source_zone_id === 'demo-prohibited-zone-a' && row.zone_type === 'PROHIBITED',
      ),
    );
    assert.ok(
      fixtureRows.some(
        (row) => row.source_zone_id === 'demo-warning-zone-b' && row.severity === 'WARNING',
      ),
    );

    const spatialQueryRows = asRows(
      await dataSource.query(
        [
          'EXPLAIN SELECT `id` FROM `restricted_zones`',
          "WHERE MBRIntersects(`geometry`, ST_GeomFromText('POLYGON((106.66 10.76, 106.67 10.76, 106.67 10.77, 106.66 10.76))', 4326, 'axis-order=long-lat'))",
        ].join(' '),
      ),
    );
    assert.ok(spatialQueryRows.length > 0);

    const invalidRing: RestrictedZoneImportRecord = {
      ...restrictedZoneSeeds[0],
      sourceZoneId: 'invalid-ring',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [106, 10],
            [107, 10],
            [107, 11],
            [106, 11],
          ],
        ],
      },
    };
    const rowCountBeforeInvalid = numberValue(
      asRows(await dataSource.query('SELECT COUNT(*) AS `count` FROM `restricted_zones`'))[0] ?? {},
      'count',
    );
    await assert.rejects(importer.importBatch([invalidRing]), RestrictedZoneImportError);
    assert.equal(
      numberValue(
        asRows(await dataSource.query('SELECT COUNT(*) AS `count` FROM `restricted_zones`'))[0] ??
          {},
        'count',
      ),
      rowCountBeforeInvalid,
    );

    await assert.rejects(insertGeometryProbe(dataSource, 'null-geometry', 'NULL'));
    await assert.rejects(
      insertGeometryProbe(
        dataSource,
        'wrong-srid',
        "ST_GeomFromText('MULTIPOLYGON(((106.7 10.7, 106.71 10.7, 106.71 10.71, 106.7 10.7)))', 0)",
      ),
    );
    await assert.rejects(
      insertGeometryProbe(
        dataSource,
        'wrong-geometry-type',
        "ST_GeomFromText('POINT(106.7 10.7)', 4326, 'axis-order=long-lat')",
      ),
    );
    await assert.rejects(
      dataSource.query(
        [
          'INSERT INTO `restricted_zones` (',
          '`source_name`, `source_zone_id`, `source_version`, `name`, `geometry`,',
          '`zone_type`, `severity`, `status`, `valid_from`, `fetched_at`, `imported_at`',
          ') SELECT `source_name`, `source_zone_id`, `source_version`, `name`, `geometry`,',
          '`zone_type`, `severity`, `status`, `valid_from`, `fetched_at`, `imported_at`',
          'FROM `restricted_zones`',
          "WHERE `source_zone_id` = 'demo-prohibited-zone-a'",
        ].join(' '),
      ),
    );

    // M6.3-M6.6 add a later output migration. Revert it first, then verify the
    // original restricted-zone schema itself can still be recreated cleanly.
    await dataSource.undoLastMigration();
    await dataSource.undoLastMigration();
    assert.equal(await dataSource.showMigrations(), true);
    await dataSource.runMigrations();
    assert.equal(await dataSource.showMigrations(), false);
    assert.deepEqual(await seedRestrictedZones(importer), {
      inserted: restrictedZoneSeeds.length,
      skipped: 0,
    });
  } finally {
    if (dataSource?.isInitialized) await dataSource.destroy();
    if (databaseCreated) await administrator.query(`DROP DATABASE \`${database}\``);
    await administrator.end();
  }
}

void run()
  .then(() => process.stdout.write('M6 restricted-zone foundation verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
