import 'reflect-metadata';

import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths, parseDatabaseEnvironment } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';

for (const path of environmentFilePaths)
  loadEnvironmentFile({ path, override: false, quiet: true });
loadEnvironmentFile({
  path: resolve(__dirname, '../../../.env.docker'),
  override: false,
  quiet: true,
});

const spatialIndexName = 'idx_restricted_zones_geometry';
const benchmarkSizes = [100, 1_000, 10_000] as const;
const benchmarkInstant = '2026-07-22 09:00:00.000';

type Scenario = Readonly<{ name: string; wkt: string }>;
type ExplainRow = Readonly<{
  Extra: string | null;
  key: string | null;
  rows: number | string;
  table: string;
  type: string;
}>;
type QueryMeasurement = Readonly<{
  key: string | null;
  p50Ms: number;
  p95Ms: number;
  resultCount: number;
  rowsExaminedEstimate: number;
}>;
type BenchmarkResult = Readonly<{
  datasetSize: number;
  scenario: string;
  baseline: QueryMeasurement;
  optimized: QueryMeasurement;
}>;

const scenarios: readonly Scenario[] = [
  {
    name: 'no-intersection',
    wkt: 'POLYGON((0 0,0.01 0,0.01 0.01,0 0.01,0 0))',
  },
  {
    name: 'boundary-touch',
    wkt: 'POLYGON((106.6 10.54,106.62 10.54,106.62 10.56,106.6 10.56,106.6 10.54))',
  },
  {
    name: 'containment',
    wkt: 'POLYGON((106.51 10.51,106.52 10.51,106.52 10.52,106.51 10.52,106.51 10.51))',
  },
  {
    name: 'polygon-hole',
    wkt: 'POLYGON((106.715 10.715,106.725 10.715,106.725 10.725,106.715 10.725,106.715 10.715))',
  },
  {
    name: 'multipolygon-second-part',
    wkt: 'POLYGON((106.91 10.91,106.92 10.91,106.92 10.92,106.91 10.92,106.91 10.91))',
  },
];

const latestEffectiveFamily = [
  'SELECT `source_name`, `source_zone_id`, MAX(`source_version`) AS `latest_version`',
  'FROM `restricted_zones`',
  "WHERE `status` = 'ACTIVE' AND `archived_at` IS NULL",
  'AND `valid_from` <= ? AND (`valid_until` IS NULL OR `valid_until` > ?)',
  'GROUP BY `source_name`, `source_zone_id`',
].join(' ');

function querySql(optimized: boolean): string {
  return [
    'SELECT z.`id` FROM `restricted_zones` z',
    `INNER JOIN (${latestEffectiveFamily}) latest`,
    'ON latest.`source_name` = z.`source_name`',
    'AND latest.`source_zone_id` = z.`source_zone_id`',
    'AND latest.`latest_version` = z.`source_version`',
    "WHERE z.`status` = 'ACTIVE' AND z.`archived_at` IS NULL",
    'AND z.`valid_from` <= ? AND (z.`valid_until` IS NULL OR z.`valid_until` > ?)',
    ...(optimized
      ? ["AND MBRIntersects(z.`geometry`, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))"]
      : []),
    "AND ST_Intersects(z.`geometry`, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))",
    'ORDER BY z.`id` ASC',
  ].join(' ');
}

function queryParameters(wkt: string, optimized: boolean): readonly string[] {
  return [
    benchmarkInstant,
    benchmarkInstant,
    benchmarkInstant,
    benchmarkInstant,
    ...(optimized ? [wkt] : []),
    wkt,
  ];
}

function rectangleWkt(index: number): string {
  const column = index % 160;
  const row = Math.floor(index / 160);
  const longitude = 102 + column * 0.045;
  const latitude = 8 + row * 0.045;
  const east = longitude + 0.018;
  const north = latitude + 0.018;
  return `MULTIPOLYGON(((${longitude} ${latitude},${east} ${latitude},${east} ${north},${longitude} ${north},${longitude} ${latitude})))`;
}

function geometryHash(wkt: string): string {
  return createHash('sha256').update(wkt).digest('hex');
}

type SeedZone = Readonly<{
  sourceZoneId: string;
  sourceVersion: number;
  status: 'ACTIVE' | 'ARCHIVED' | 'DRAFT';
  validFrom: string;
  validUntil: string | null;
  wkt: string;
}>;

const specialZones: readonly SeedZone[] = [
  {
    sourceZoneId: 'boundary',
    sourceVersion: 1,
    status: 'ACTIVE',
    validFrom: '2025-01-01 00:00:00.000',
    validUntil: null,
    wkt: 'MULTIPOLYGON(((106.5 10.5,106.6 10.5,106.6 10.6,106.5 10.6,106.5 10.5)))',
  },
  {
    sourceZoneId: 'hole',
    sourceVersion: 1,
    status: 'ACTIVE',
    validFrom: '2025-01-01 00:00:00.000',
    validUntil: null,
    wkt: 'MULTIPOLYGON(((106.7 10.7,106.75 10.7,106.75 10.75,106.7 10.75,106.7 10.7),(106.71 10.71,106.74 10.71,106.74 10.74,106.71 10.74,106.71 10.71)))',
  },
  {
    sourceZoneId: 'multi',
    sourceVersion: 1,
    status: 'ACTIVE',
    validFrom: '2025-01-01 00:00:00.000',
    validUntil: null,
    wkt: 'MULTIPOLYGON(((106.8 10.8,106.82 10.8,106.82 10.82,106.8 10.82,106.8 10.8)),((106.9 10.9,106.93 10.9,106.93 10.93,106.9 10.93,106.9 10.9)))',
  },
  {
    sourceZoneId: 'lifecycle',
    sourceVersion: 1,
    status: 'ARCHIVED',
    validFrom: '2025-01-01 00:00:00.000',
    validUntil: null,
    wkt: 'MULTIPOLYGON(((106.5 10.5,106.55 10.5,106.55 10.55,106.5 10.55,106.5 10.5)))',
  },
  {
    sourceZoneId: 'future',
    sourceVersion: 1,
    status: 'ACTIVE',
    validFrom: '2027-01-01 00:00:00.000',
    validUntil: null,
    wkt: 'MULTIPOLYGON(((106.5 10.5,106.55 10.5,106.55 10.55,106.5 10.55,106.5 10.5)))',
  },
  {
    sourceZoneId: 'versioned',
    sourceVersion: 1,
    status: 'ACTIVE',
    validFrom: '2025-01-01 00:00:00.000',
    validUntil: null,
    wkt: 'MULTIPOLYGON(((106.5 10.5,106.55 10.5,106.55 10.55,106.5 10.55,106.5 10.5)))',
  },
  {
    sourceZoneId: 'versioned',
    sourceVersion: 2,
    status: 'ACTIVE',
    validFrom: '2025-01-01 00:00:00.000',
    validUntil: null,
    wkt: 'MULTIPOLYGON(((107.5 11.5,107.55 11.5,107.55 11.55,107.5 11.55,107.5 11.5)))',
  },
];

async function insertZones(dataSource: DataSource, from: number, to: number): Promise<void> {
  const zones: SeedZone[] = [];
  for (let index = from; index < to; index += 1) {
    if (index < specialZones.length) {
      zones.push(specialZones[index]);
      continue;
    }
    zones.push({
      sourceZoneId: `grid-${index}`,
      sourceVersion: 1,
      status: index % 19 === 0 ? 'DRAFT' : 'ACTIVE',
      validFrom: '2025-01-01 00:00:00.000',
      validUntil: index % 31 === 0 ? '2026-01-01 00:00:00.000' : null,
      wkt: rectangleWkt(index),
    });
  }

  for (let offset = 0; offset < zones.length; offset += 250) {
    const batch = zones.slice(offset, offset + 250);
    const values: unknown[] = [];
    const placeholders = batch.map((zone, batchIndex) => {
      const absoluteIndex = from + offset + batchIndex;
      values.push(
        'm14-benchmark',
        zone.sourceZoneId,
        zone.sourceVersion,
        `Benchmark zone ${absoluteIndex}`,
        zone.wkt,
        geometryHash(zone.wkt),
        JSON.stringify({ srid: 4326, type: 'MultiPolygon', validatorVersion: 'm14-benchmark' }),
        zone.status,
        zone.validFrom,
        zone.validUntil,
        zone.status === 'ARCHIVED' ? benchmarkInstant : null,
      );
      return [
        '(?, ?, ?, ?,',
        "ST_GeomFromText(?, 4326, 'axis-order=long-lat'),",
        "?, CAST(? AS JSON), 'PROHIBITED', 'CRITICAL', ?, ?, ?,",
        "'M14 benchmark', '2026-07-22 08:00:00.000', '2026-07-22 08:00:00.000', ?,",
        "'v1', 1, '2026-07-22 08:00:00.000', '2026-07-22 08:00:00.000')",
      ].join(' ');
    });
    await dataSource.query(
      [
        'INSERT INTO `restricted_zones`',
        '(`source_name`,`source_zone_id`,`source_version`,`name`,`geometry`,`geometry_hash`,',
        '`geometry_summary`,`zone_type`,`severity`,`status`,`valid_from`,`valid_until`,',
        '`source_reference`,`fetched_at`,`imported_at`,`archived_at`,`metadata_version`,',
        '`row_version`,`created_at`,`updated_at`) VALUES',
        placeholders.join(','),
      ].join(' '),
      values,
    );
  }
}

function percentile(values: readonly number[], ratio: number): number {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1)];
}

async function measure(
  dataSource: DataSource,
  scenario: Scenario,
  optimized: boolean,
  iterations: number,
): Promise<QueryMeasurement & Readonly<{ ids: readonly string[] }>> {
  const sql = querySql(optimized);
  const parameters = queryParameters(scenario.wkt, optimized);
  const explain = await dataSource.query<readonly ExplainRow[]>(`EXPLAIN ${sql}`, parameters);
  const zonePlan = explain.find((row) => row.table === 'z') ?? explain.at(-1);
  assert.ok(zonePlan, 'Expected a query plan for restricted zones');
  for (let warmup = 0; warmup < 2; warmup += 1) await dataSource.query(sql, parameters);
  const timings: number[] = [];
  let rows: readonly Readonly<{ id: string }>[] = [];
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const started = performance.now();
    rows = await dataSource.query(sql, parameters);
    timings.push(performance.now() - started);
  }
  return {
    ids: rows.map((row) => String(row.id)),
    key: zonePlan.key,
    p50Ms: percentile(timings, 0.5),
    p95Ms: percentile(timings, 0.95),
    resultCount: rows.length,
    rowsExaminedEstimate: Number(zonePlan.rows),
  };
}

export async function runM14SpatialBenchmark(
  options: Readonly<{ iterations?: number; maximumSize?: number }> = {},
): Promise<
  Readonly<{ artifactPath: string; mysqlVersion: string; results: readonly BenchmarkResult[] }>
> {
  const environment = parseDatabaseEnvironment(process.env);
  const database = `skyroute_m14_spatial_${Date.now()}_${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const adminConnection = await createConnection({
    host: environment.DB_HOST,
    password: environment.DB_PASSWORD,
    port: environment.DB_PORT,
    user: environment.DB_USERNAME,
  });
  let created = false;
  let dataSource: DataSource | undefined;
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
    const indexRows = await dataSource.query<readonly Readonly<{ INDEX_NAME: string }>[]>(
      "SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'restricted_zones' AND INDEX_TYPE = 'SPATIAL'",
    );
    assert.ok(indexRows.some((row) => row.INDEX_NAME === spatialIndexName));
    const versionRows = await dataSource.query<readonly Readonly<{ version: string }>[]>(
      'SELECT VERSION() AS version',
    );
    const results: BenchmarkResult[] = [];
    let seeded = 0;
    const maximumSize = options.maximumSize ?? 10_000;
    for (const datasetSize of benchmarkSizes.filter((size) => size <= maximumSize)) {
      await insertZones(dataSource, seeded, datasetSize);
      seeded = datasetSize;
      for (const scenario of scenarios) {
        const baseline = await measure(dataSource, scenario, false, options.iterations ?? 8);
        const optimized = await measure(dataSource, scenario, true, options.iterations ?? 8);
        assert.deepEqual(
          optimized.ids,
          baseline.ids,
          `Spatial result mismatch for ${scenario.name} at ${datasetSize}`,
        );
        if (scenario.name === 'boundary-touch' || scenario.name === 'containment')
          assert.ok(baseline.ids.includes('1'), `${scenario.name} must include the boundary zone`);
        if (scenario.name === 'polygon-hole')
          assert.equal(
            baseline.ids.includes('2'),
            false,
            'A query inside a hole must not intersect',
          );
        if (scenario.name === 'multipolygon-second-part')
          assert.ok(baseline.ids.includes('3'), 'The second MultiPolygon part must intersect');
        assert.equal(baseline.ids.includes('4'), false, 'Archived zones must be excluded');
        assert.equal(baseline.ids.includes('5'), false, 'Future zones must be excluded');
        assert.equal(
          baseline.ids.includes('6'),
          false,
          'Superseded zone versions must be excluded',
        );
        results.push({ datasetSize, scenario: scenario.name, baseline, optimized });
      }
    }
    const largestResults = results.filter((result) => result.datasetSize === seeded);
    assert.ok(
      largestResults.some((result) => result.optimized.key === spatialIndexName),
      'Expected the optimized query planner to use the spatial index',
    );
    const artifactPath = resolve(tmpdir(), `skyroute-m14-spatial-${Date.now()}.json`);
    const mysqlVersion = versionRows[0]?.version ?? 'unknown';
    await writeFile(
      artifactPath,
      JSON.stringify({ database: 'isolated-temporary', mysqlVersion, results }, null, 2),
      'utf8',
    );
    return { artifactPath, mysqlVersion, results };
  } finally {
    if (dataSource?.isInitialized) await dataSource.destroy();
    if (created) await adminConnection.query(`DROP DATABASE IF EXISTS \`${database}\``);
    await adminConnection.end();
  }
}

async function main(): Promise<void> {
  const report = await runM14SpatialBenchmark();
  for (const result of report.results) {
    process.stdout.write(
      `${result.datasetSize}\t${result.scenario}\tbaseline ${result.baseline.p50Ms.toFixed(2)}/${result.baseline.p95Ms.toFixed(2)} ms\toptimized ${result.optimized.p50Ms.toFixed(2)}/${result.optimized.p95Ms.toFixed(2)} ms\tkey ${result.optimized.key ?? 'none'}\n`,
    );
  }
  process.stdout.write(`MySQL ${report.mysqlVersion}; artifact: ${report.artifactPath}\n`);
}

if (require.main === module)
  void main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
  });
