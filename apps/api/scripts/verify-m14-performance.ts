import 'reflect-metadata';

import assert from 'node:assert/strict';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { hash } from 'bcryptjs';
import { config as loadEnvironmentFile } from 'dotenv';
import Redis from 'ioredis';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths, parseDatabaseEnvironment } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { UserRole } from '../src/modules/users/entities/user.enums';
import { FlightPlansService } from '../src/modules/flight-plans/flight-plans.service';
import { FlightPlanStatus } from '../src/modules/flight-plans/entities/flight-plan.enums';
import { runM14SpatialBenchmark } from './benchmark-m14-spatial';
import { scanM14ClientBuild } from './verify-m14-client-bundle';

for (const path of environmentFilePaths)
  loadEnvironmentFile({ path, override: false, quiet: true });
loadEnvironmentFile({
  path: resolve(__dirname, '../../../.env.docker'),
  override: false,
  quiet: true,
});

const workspaceRoot = resolve(__dirname, '../../..');
const webRoot = resolve(workspaceRoot, 'apps/web');
const expectedIndexes = {
  flight_log_source_files: {
    idx_flight_log_source_files_scan_completed_id: ['scan_status', 'scan_completed_at', 'id'],
  },
  flight_logs: {
    idx_flight_logs_owner_archived_created_id: ['owner_id', 'archived_at', 'created_at', 'id'],
    idx_flight_logs_owner_plan_created_id: ['owner_id', 'flight_plan_id', 'created_at', 'id'],
    idx_flight_logs_owner_quality_created_id: ['owner_id', 'quality_status', 'created_at', 'id'],
  },
  flight_plans: {
    idx_flight_plans_owner_archived_scheduled_id: ['owner_id', 'archived_at', 'scheduled_at', 'id'],
    idx_flight_plans_owner_status_archived_scheduled_id: [
      'owner_id',
      'status',
      'archived_at',
      'scheduled_at',
      'id',
    ],
  },
} as const;

type ExplainRow = Readonly<{ key: string | null; rows: number | string; table: string }>;
type IndexRow = Readonly<{
  COLUMN_NAME: string;
  INDEX_NAME: string;
  NON_UNIQUE: number;
  SEQ_IN_INDEX: number;
}>;
type RouteStat = Readonly<{
  firstLoadChunkPaths: readonly string[];
  firstLoadUncompressedJsBytes: number;
  route: string;
}>;
type AuthenticationResponse = Readonly<{ accessToken: string }>;
type FlightPlanPageResponse = Readonly<{
  items: readonly Readonly<Record<string, unknown>>[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}>;

const verifierPassword = 'M14 verifier password 123!';

async function indexesFor(dataSource: DataSource, table: string): Promise<Map<string, string[]>> {
  const rows = await dataSource.query<readonly IndexRow[]>(
    `SELECT INDEX_NAME, COLUMN_NAME, SEQ_IN_INDEX, NON_UNIQUE
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
     ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
    [table],
  );
  const indexes = new Map<string, string[]>();
  for (const row of rows) {
    const columns = indexes.get(row.INDEX_NAME) ?? [];
    columns.push(row.COLUMN_NAME);
    indexes.set(row.INDEX_NAME, columns);
  }
  return indexes;
}

async function assertExpectedIndexes(dataSource: DataSource): Promise<void> {
  for (const [table, expected] of Object.entries(expectedIndexes)) {
    const indexes = await indexesFor(dataSource, table);
    for (const [name, columns] of Object.entries(expected))
      assert.deepEqual(indexes.get(name), columns, `${table}.${name}`);
  }
  const spatial = await dataSource.query<readonly Readonly<{ INDEX_NAME: string }>[]>(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'restricted_zones' AND INDEX_TYPE = 'SPATIAL'`,
  );
  assert.deepEqual(
    spatial.map((row) => row.INDEX_NAME),
    ['idx_restricted_zones_geometry'],
  );
}

async function seedPrivateLists(dataSource: DataSource): Promise<void> {
  const passwordHash = await hash(verifierPassword, 4);
  await dataSource.query(
    `INSERT INTO users
    (id,email,password_hash,display_name,role,status,archived_at)
    VALUES
    (900001,'m14-a@example.test',?,'M14 User A','USER','ACTIVE',NULL),
    (900002,'m14-b@example.test',?,'M14 User B','USER','ACTIVE',NULL)`,
    [passwordHash, passwordHash],
  );
  await dataSource.query(`INSERT INTO drone_models
    (id,manufacturer,model_name,weight_kg,cruise_speed_mps,max_speed_mps,max_wind_speed_mps,nominal_flight_minutes,version,status,effective_at,published_at)
    VALUES (900001,'M14','Verifier',1,10,20,12,30,1,'ACTIVE',NOW(3),NOW(3))`);
  await dataSource.query(`INSERT INTO user_drones
    (id,owner_id,drone_model_id,display_name,is_custom_configuration,status)
    VALUES
    (900001,900001,900001,'Verifier A',FALSE,'ACTIVE'),
    (900002,900002,900001,'Verifier B',FALSE,'ACTIVE')`);
  await dataSource.query(`INSERT INTO batteries
    (id,user_drone_id,name,capacity,health_percent,status)
    VALUES
    (900001,900001,'Battery A',5000,100,'ACTIVE'),
    (900002,900002,'Battery B',5000,100,'ACTIVE')`);
  const values: unknown[] = [];
  const placeholders: string[] = [];
  for (let index = 0; index < 2_400; index += 1) {
    const owner = index % 2 === 0 ? 900001 : 900002;
    values.push(
      owner,
      owner,
      owner,
      `M14 plan ${index.toString().padStart(3, '0')}`,
      index % 3 === 0 ? 'READY' : 'DRAFT',
      `2026-08-${String((index % 28) + 1).padStart(2, '0')} 09:00:00.000`,
    );
    placeholders.push('(?,?,?,?,?,?,20.00,NULL)');
  }
  await dataSource.query(
    `INSERT INTO flight_plans
      (owner_id,user_drone_id,battery_id,name,status,scheduled_at,reserve_percent,archived_at)
     VALUES ${placeholders.join(',')}`,
    values,
  );
}

async function assertQueryPlans(dataSource: DataSource): Promise<void> {
  await dataSource.query('ANALYZE TABLE flight_plans');
  const planRows = await dataSource.query<readonly ExplainRow[]>(
    `EXPLAIN SELECT id FROM flight_plans
     WHERE owner_id = 900001 AND status = 'READY' AND archived_at IS NULL
       AND scheduled_at BETWEEN '2026-08-01' AND '2026-09-01'
     ORDER BY scheduled_at ASC, id ASC LIMIT 20`,
  );
  assert.equal(
    planRows.find((row) => row.table === 'flight_plans')?.key,
    'idx_flight_plans_owner_status_archived_scheduled_id',
  );

  const scheduledRows = await dataSource.query<readonly ExplainRow[]>(
    `EXPLAIN SELECT id FROM flight_plans
     WHERE owner_id = 900001 AND archived_at IS NULL
       AND scheduled_at BETWEEN '2026-08-01' AND '2026-09-01'
     ORDER BY scheduled_at ASC, id ASC LIMIT 20`,
  );
  assert.ok(
    [
      'idx_flight_plans_owner_archived_scheduled_id',
      'idx_flight_plans_owner_status_archived_scheduled_id',
    ].includes(scheduledRows.find((row) => row.table === 'flight_plans')?.key ?? ''),
    'Expected an owner-scoped M14 composite access path',
  );
}

async function assertPaginationContract(dataSource: DataSource): Promise<void> {
  const service = new FlightPlansService(
    dataSource,
    null as never,
    null as never,
    null as never,
    null as never,
  );
  const principal = { role: UserRole.USER, sessionId: 'm14', userId: '900001' } as const;
  const first = await service.list(principal, { page: 1, pageSize: 20 });
  const second = await service.list(principal, { page: 2, pageSize: 20 });
  assert.equal(first.total, 1_200);
  assert.equal(first.totalPages, 60);
  assert.equal(first.items.length, 20);
  assert.equal(second.items.length, 20);
  assert.equal(
    first.items.some((item) => item.userDroneName === 'Verifier B'),
    false,
  );
  assert.equal(
    new Set([...first.items, ...second.items].map((item) => item.id)).size,
    40,
    'Stable pagination must not duplicate rows',
  );
  const filtered = await service.list(principal, {
    page: 1,
    pageSize: 20,
    status: FlightPlanStatus.READY,
  });
  assert.ok(filtered.total > 0);
  assert.ok(filtered.items.every((item) => item.status === FlightPlanStatus.READY));
  const empty = await service.list(principal, { page: 500, pageSize: 20 });
  assert.deepEqual(empty.items, []);
}

function addressPort(value: string | AddressInfo | null): number {
  if (value === null || typeof value === 'string') throw new Error('Expected a TCP address');
  return value.port;
}

async function asJson<T>(response: Response): Promise<Readonly<{ body: T; status: number }>> {
  return { body: (await response.json()) as T, status: response.status };
}

async function deleteRedisPrefix(redis: Redis, prefix: string): Promise<void> {
  let cursor = '0';
  do {
    const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', `${prefix}:*`, 'COUNT', 200);
    cursor = nextCursor;
    if (keys.length > 0) await redis.del(...keys);
  } while (cursor !== '0');
}

async function assertApiPagination(database: string): Promise<void> {
  const originalDatabase = process.env.DB_DATABASE;
  const originalAccessSecret = process.env.JWT_ACCESS_SECRET;
  const originalQueuePrefix = process.env.ANALYSIS_QUEUE_PREFIX;
  const originalRateLimitPrefix = process.env.AUTH_RATE_LIMIT_KEY_PREFIX;
  const queuePrefix = `m14-${process.pid}-${Date.now()}`;
  const rateLimitPrefix = `skyroute:m14:${process.pid}:${Date.now()}`;
  process.env.DB_DATABASE = database;
  process.env.JWT_ACCESS_SECRET = 'm14-verifier-access-secret-at-least-32-characters';
  process.env.ANALYSIS_QUEUE_PREFIX = queuePrefix;
  process.env.AUTH_RATE_LIMIT_KEY_PREFIX = rateLimitPrefix;
  let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;

  try {
    const { AppModule } = await import('../src/app.module');
    const { configureApiApplication } = await import('../src/bootstrap');
    app = await NestFactory.create(AppModule, { bufferLogs: true });
    configureApiApplication(app);
    await app.listen(0, '127.0.0.1');
    const server = app.getHttpServer() as unknown as { address(): string | AddressInfo | null };
    const endpoint = `http://127.0.0.1:${addressPort(server.address())}`;

    const login = async (email: string): Promise<string> => {
      const response = await asJson<AuthenticationResponse>(
        await fetch(`${endpoint}/auth/login`, {
          body: JSON.stringify({ email, password: verifierPassword }),
          headers: {
            'content-type': 'application/json',
            'x-correlation-id': `m14-login-${email}`,
          },
          method: 'POST',
        }),
      );
      assert.equal(response.status, 200);
      return response.body.accessToken;
    };
    const list = async (
      token: string,
      query: string,
    ): Promise<Readonly<{ body: FlightPlanPageResponse; status: number }>> =>
      asJson<FlightPlanPageResponse>(
        await fetch(`${endpoint}/flight-plans?${query}`, {
          headers: {
            authorization: `Bearer ${token}`,
            'x-correlation-id': `m14-list-${query}`,
          },
        }),
      );

    const [userAToken, userBToken] = await Promise.all([
      login('m14-a@example.test'),
      login('m14-b@example.test'),
    ]);
    const first = await list(userAToken, 'page=1&pageSize=20&status=READY');
    assert.equal(first.status, 200);
    assert.equal(first.body.total, 400);
    assert.equal(first.body.totalPages, 20);
    assert.equal(first.body.items.length, 20);
    assert.ok(first.body.items.every((item) => item.status === FlightPlanStatus.READY));
    assert.ok(
      first.body.items.every((item) => !('waypoints' in item) && !('routeGeometry' in item)),
    );

    const second = await list(userAToken, 'page=2&pageSize=20&status=READY');
    assert.equal(second.status, 200);
    assert.equal(
      new Set([...first.body.items, ...second.body.items].map((item) => item.id)).size,
      40,
    );
    const otherOwner = await list(userBToken, 'page=1&pageSize=20');
    assert.equal(otherOwner.status, 200);
    assert.equal(otherOwner.body.total, 1_200);
    assert.equal(
      otherOwner.body.items.some((item) =>
        first.body.items.some((firstItem) => firstItem.id === item.id),
      ),
      false,
    );
    const empty = await list(userAToken, 'page=500&pageSize=20');
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.body.items, []);
    const invalid = await list(userAToken, 'page=1&pageSize=101');
    assert.equal(invalid.status, 400);
  } finally {
    if (app !== undefined) await app.close();
    const redis = new Redis({
      host: process.env.REDIS_HOST ?? '127.0.0.1',
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      password: process.env.REDIS_PASSWORD || undefined,
      port: Number(process.env.REDIS_PORT ?? 6379),
    });
    try {
      await redis.connect();
      await deleteRedisPrefix(redis, queuePrefix);
      await deleteRedisPrefix(redis, rateLimitPrefix);
      await redis.quit();
    } finally {
      if (redis.status !== 'end') redis.disconnect();
    }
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

function buildWeb(): void {
  const executable = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
  const result = spawnSync(executable, ['--filter', '@skyroute/web', 'build'], {
    cwd: workspaceRoot,
    encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'production' },
    shell: process.platform === 'win32',
    stdio: 'pipe',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${result.stdout ?? ''}\n${result.stderr ?? ''}`);
}

function assertBundleBoundaries(): void {
  scanM14ClientBuild();
  const stats = JSON.parse(
    readFileSync(resolve(webRoot, '.next/diagnostics/route-bundle-stats.json'), 'utf8'),
  ) as readonly RouteStat[];
  const unrelated = new Set(['/', '/dashboard', '/flight-plans', '/flight-logs']);
  for (const stat of stats.filter((entry) => unrelated.has(entry.route))) {
    for (const chunkPath of stat.firstLoadChunkPaths) {
      const content = readFileSync(resolve(webRoot, chunkPath), 'utf8');
      assert.equal(
        /loadMapLibre|route-map-marker|admin-restricted-zone-geometry/.test(content),
        false,
        `MapLibre leaked into ${stat.route}: ${chunkPath}`,
      );
    }
  }
  const staticRoot = resolve(webRoot, '.next/static/chunks');
  const chunkFiles = readdirSync(staticRoot).filter((name) => name.endsWith('.js'));
  const mapLoaderChunks = chunkFiles
    .map((name) => ({ content: readFileSync(resolve(staticRoot, name), 'utf8'), name }))
    .filter(({ content }) => /loadMapLibre|admin-restricted-zone-geometry/.test(content));
  assert.ok(mapLoaderChunks.length > 0, 'Expected separately emitted map component chunks');
  const dynamicTargets = mapLoaderChunks.flatMap(({ content }) =>
    [...content.matchAll(/static\/chunks\/([^"']+\.js)/g)].map((match) => match[1]),
  );
  assert.ok(
    dynamicTargets.some((name) => statSync(resolve(staticRoot, name)).size > 500_000),
    'Expected map components to reference the separately emitted MapLibre library chunk',
  );
  const routeEditor = readFileSync(
    resolve(webRoot, 'src/features/flight-plans/components/route-editor.tsx'),
    'utf8',
  );
  assert.match(routeEditor, /lazy-route-map/);
  assert.doesNotMatch(routeEditor, /from ['"]\.\/route-map['"]/);
  for (const path of ['src/app/page.tsx', 'src/features/dashboard/components/dashboard-page.tsx']) {
    const absolute = resolve(webRoot, path);
    if (statSync(absolute).isFile())
      assert.doesNotMatch(readFileSync(absolute, 'utf8'), /maplibre/);
  }
}

async function waitForWeb(baseUrl: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch {
      // The production server is still starting.
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
  }
  throw new Error('Next production server did not start');
}

function stopProcess(child: ChildProcess): void {
  if (child.exitCode !== null) return;
  if (process.platform === 'win32' && child.pid !== undefined) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  child.kill('SIGTERM');
}

async function smokeWeb(): Promise<void> {
  const port = 31_000 + Math.floor(Math.random() * 1_000);
  const nextCli = resolve(workspaceRoot, 'node_modules/next/dist/bin/next');
  const child = spawn(
    process.execPath,
    [nextCli, 'start', webRoot, '-H', '127.0.0.1', '-p', String(port)],
    {
      cwd: webRoot,
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: 'ignore',
    },
  );
  try {
    const baseUrl = `http://127.0.0.1:${port}`;
    await waitForWeb(baseUrl);
    for (const path of ['/', '/dashboard', '/flight-plans/new', '/admin/restricted-zones']) {
      const response = await fetch(`${baseUrl}${path}`, { redirect: 'manual' });
      assert.ok([200, 307, 308].includes(response.status), `${path}: ${response.status}`);
    }
  } finally {
    stopProcess(child);
  }
}

async function run(): Promise<void> {
  const environment = parseDatabaseEnvironment(process.env);
  const database = `skyroute_m14_performance_${Date.now()}_${randomUUID().replaceAll('-', '').slice(0, 8)}`;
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
    assert.equal(await dataSource.showMigrations(), false);
    await assertExpectedIndexes(dataSource);
    await dataSource.undoLastMigration();
    assert.ok(
      (await indexesFor(dataSource, 'flight_plans')).has('idx_flight_plans_owner_id_status'),
    );
    await dataSource.runMigrations();
    await assertExpectedIndexes(dataSource);
    await seedPrivateLists(dataSource);
    await assertQueryPlans(dataSource);
    await assertPaginationContract(dataSource);
    await assertApiPagination(database);
  } finally {
    if (dataSource?.isInitialized) await dataSource.destroy();
    if (created) await adminConnection.query(`DROP DATABASE IF EXISTS \`${database}\``);
    await adminConnection.end();
  }

  const benchmark = await runM14SpatialBenchmark({ iterations: 4 });
  assert.equal(benchmark.results.length, 15);
  buildWeb();
  assertBundleBoundaries();
  await smokeWeb();
  process.stdout.write(
    `M14 performance verifier passed; benchmark artifact: ${benchmark.artifactPath}\n`,
  );
}

void run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
