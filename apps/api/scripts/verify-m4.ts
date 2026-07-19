import assert from 'node:assert/strict';

import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { geodesicDistanceMeters } from '../src/modules/flight-plans/route-calculation.service';

type SpatialVerificationRow = Readonly<Record<string, unknown>>;

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

function asRows(value: unknown): readonly SpatialVerificationRow[] {
  if (!Array.isArray(value) || !value.every((row) => typeof row === 'object' && row !== null)) {
    throw new Error('Expected spatial verification rows');
  }

  return value as readonly SpatialVerificationRow[];
}

function numberValue(row: SpatialVerificationRow, key: string): number {
  const value = Number(row[key]);
  if (!Number.isFinite(value)) throw new Error(`Expected finite ${key}`);
  return value;
}

function stringValue(row: SpatialVerificationRow, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') throw new Error(`Expected ${key}`);
  return value;
}

async function run(): Promise<void> {
  const database = `skyroute_m4_${process.pid}_${Date.now()}`;
  assert.match(database, /^skyroute_m4_\d+_\d+$/);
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

    const waypointSchemaRows = asRows(await dataSource.query('SHOW CREATE TABLE `waypoints`'));
    const flightPlanSchemaRows = asRows(await dataSource.query('SHOW CREATE TABLE `flight_plans`'));
    const waypointSchema = stringValue(waypointSchemaRows[0] ?? {}, 'Create Table');
    const flightPlanSchema = stringValue(flightPlanSchemaRows[0] ?? {}, 'Create Table');
    assert.match(waypointSchema, /POINT/i);
    assert.match(waypointSchema, /SRID 4326/);
    assert.match(waypointSchema, /NOT NULL/);
    assert.match(flightPlanSchema, /LINESTRING/i);
    assert.match(flightPlanSchema, /SRID 4326/);
    assert.match(flightPlanSchema, /DEFAULT NULL/);

    await dataSource.query(
      `CREATE TABLE \`m4_spatial_probe\` (
         \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
         \`point\` POINT SRID 4326 NOT NULL,
         \`line\` LINESTRING SRID 4326 NULL,
         PRIMARY KEY (\`id\`)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
    );
    await dataSource.query(
      `INSERT INTO \`m4_spatial_probe\` (\`point\`, \`line\`)
       VALUES (
         ST_GeomFromText('POINT(106.660172 10.762622)', 4326, 'axis-order=long-lat'),
         ST_GeomFromText('LINESTRING(106.660172 10.762622,106.670172 10.772622,106.680172 10.782622)', 4326, 'axis-order=long-lat')
       )`,
    );
    await dataSource.query(
      `INSERT INTO \`m4_spatial_probe\` (\`point\`, \`line\`)
       VALUES (ST_GeomFromText('POINT(106.660172 10.762622)', 4326, 'axis-order=long-lat'), NULL)`,
    );
    await assert.rejects(
      dataSource.query(
        `INSERT INTO \`m4_spatial_probe\` (\`point\`, \`line\`)
         VALUES (
           ST_GeomFromText('POINT(106.660172 10.762622)', 0, 'axis-order=long-lat'),
           NULL
         )`,
      ),
    );
    const probeRows = asRows(
      await dataSource.query(
        `SELECT ST_SRID(\`point\`) AS \`point_srid\`,
                ST_X(\`point\`) AS \`native_x\`,
                ST_Y(\`point\`) AS \`native_y\`,
                ST_AsText(\`line\`, 'axis-order=long-lat') AS \`line_wkt\`
           FROM \`m4_spatial_probe\`
          WHERE \`id\` = 1`,
      ),
    );
    const probe = probeRows[0];
    if (probe === undefined) throw new Error('Expected spatial probe result');
    assert.equal(numberValue(probe, 'point_srid'), 4326);
    // MySQL exposes EPSG:4326's native latitude-longitude axis through ST_X/ST_Y.
    // Application reads and writes explicitly with axis-order=long-lat at every boundary.
    assert.equal(numberValue(probe, 'native_x'), 10.762622);
    assert.equal(numberValue(probe, 'native_y'), 106.660172);
    assert.match(stringValue(probe, 'line_wkt'), /106\.660172 10\.762622.*106\.680172 10\.782622/);
    const nullableLineRows = asRows(
      await dataSource.query(
        'SELECT `line` IS NULL AS `line_is_null` FROM `m4_spatial_probe` WHERE `id` = 2',
      ),
    );
    assert.equal(numberValue(nullableLineRows[0] ?? {}, 'line_is_null'), 1);

    const rows = asRows(
      await dataSource.query(
        `SELECT
           ST_SRID(ST_GeomFromText('LINESTRING(106.660172 10.762622,106.670172 10.772622)', 4326, 'axis-order=long-lat')) AS \`srid\`,
           ST_AsText(ST_GeomFromText('LINESTRING(106.660172 10.762622,106.670172 10.772622)', 4326, 'axis-order=long-lat'), 'axis-order=long-lat') AS \`geometry_wkt\`,
           ST_Distance(
             ST_GeomFromText('POINT(106.660172 10.762622)', 4326, 'axis-order=long-lat'),
             ST_GeomFromText('POINT(106.670172 10.772622)', 4326, 'axis-order=long-lat'),
             'metre'
           ) AS \`distance_meters\``,
      ),
    );
    const row = rows[0];
    if (row === undefined) throw new Error('Expected spatial verification result');
    assert.equal(numberValue(row, 'srid'), 4326);
    assert.match(stringValue(row, 'geometry_wkt'), /106\.660172 10\.762622/);
    assert.match(stringValue(row, 'geometry_wkt'), /106\.670172 10\.772622/);

    const mysqlDistanceMeters = numberValue(row, 'distance_meters');
    const haversineDistanceMeters = geodesicDistanceMeters(
      { latitude: 10.762622, longitude: 106.660172 },
      { latitude: 10.772622, longitude: 106.670172 },
    );
    assert.ok(mysqlDistanceMeters > 0);
    assert.ok(Math.abs(mysqlDistanceMeters - haversineDistanceMeters) / mysqlDistanceMeters < 0.01);

    await dataSource.undoLastMigration();
    assert.equal(await dataSource.showMigrations(), true);
    await dataSource.runMigrations();
    assert.equal(await dataSource.showMigrations(), false);
  } finally {
    if (dataSource?.isInitialized) await dataSource.destroy();
    if (databaseCreated) await administrator.query(`DROP DATABASE \`${database}\``);
    await administrator.end();
  }
}

void run()
  .then(() => process.stdout.write('M4 MySQL spatial and route calculation verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
