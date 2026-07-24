import 'reflect-metadata';

import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';

import { NestFactory } from '@nestjs/core';
import { config as loadEnvironmentFile } from 'dotenv';
import Redis from 'ioredis';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { CorrelationContextService } from '../src/common/context/correlation-context.service';
import { DeadLetterQueueService } from '../src/common/operations/dead-letter-queue.service';
import { OperationalAlertService } from '../src/common/operations/operational-alert.service';
import { ProviderExecutionService } from '../src/common/operations/provider-execution.service';
import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { UserRole } from '../src/modules/users/entities/user.enums';

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}
loadEnvironmentFile({
  path: resolve(__dirname, '../../../.env.docker'),
  override: false,
  quiet: true,
});
process.env.OBJECT_STORAGE_ACCESS_KEY ||= process.env.MINIO_ROOT_USER ?? '';
process.env.OBJECT_STORAGE_SECRET_KEY ||= process.env.MINIO_ROOT_PASSWORD ?? '';

type Login = Readonly<{ accessToken: string }>;
type Operations = Readonly<{
  alerts: readonly Readonly<{ code: string; state: string }>[];
  deadLetters: Readonly<{ count: number }>;
  errors: readonly Readonly<{ correlationId: string | null; errorCode: string }>[];
  metrics: readonly Readonly<{
    labels: Readonly<Record<string, string>>;
    name: string;
  }>[];
  readiness: Readonly<{ status: string }>;
}>;

function port(address: string | AddressInfo | null): number {
  if (address === null || typeof address === 'string') throw new Error('Expected API TCP address');
  return address.port;
}

async function removeRedisPrefix(redis: Redis, prefix: string): Promise<void> {
  let cursor = '0';
  do {
    const [next, keys] = await redis.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 100);
    cursor = next;
    if (keys.length > 0) await redis.del(...keys);
  } while (cursor !== '0');
}

async function request<T>(
  baseUrl: string,
  method: 'GET' | 'POST',
  path: string,
  options: Readonly<{
    body?: Readonly<Record<string, unknown>>;
    correlationId: string;
    token?: string;
  }>,
): Promise<Readonly<{ body: T; correlationId: string | null; raw: string; status: number }>> {
  const response = await fetch(`${baseUrl}${path}`, {
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    headers: {
      ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(options.token === undefined ? {} : { authorization: `Bearer ${options.token}` }),
      'x-correlation-id': options.correlationId,
    },
    method,
  });
  const raw = await response.text();
  return {
    body: raw.length === 0 ? ({} as T) : (JSON.parse(raw) as T),
    correlationId: response.headers.get('x-correlation-id'),
    raw,
    status: response.status,
  };
}

async function runOnce(runNumber: number): Promise<void> {
  const suffix = `${process.pid}-${Date.now()}-${runNumber}`;
  const database = `skyroute_m14_operations_${process.pid}_${Date.now()}_${runNumber}`;
  const queuePrefix = `skyroute:m14:operations:${suffix}:queue`;
  const authPrefix = `skyroute:m14:operations:${suffix}:auth`;
  const securityPrefix = `skyroute:m14:operations:${suffix}:security`;
  const environment = {
    ANALYSIS_QUEUE_PREFIX: queuePrefix,
    ANALYSIS_WORKER_ENABLED: 'false',
    AUTH_RATE_LIMIT_KEY_PREFIX: authPrefix,
    DB_DATABASE: database,
    FLIGHT_LOG_MALWARE_SCANNER_MODE: 'DETERMINISTIC_TEST',
    FLIGHT_LOG_PROCESSING_WORKER_ENABLED: 'false',
    FLIGHT_LOG_SCAN_WORKER_ENABLED: 'false',
    JWT_ACCESS_SECRET: 'm14-operations-verifier-secret-with-at-least-32-characters',
    NODE_ENV: 'test',
    SECURITY_RATE_LIMIT_KEY_PREFIX: securityPrefix,
  } as const;
  const original = Object.fromEntries(
    Object.keys(environment).map((key) => [key, process.env[key]]),
  ) as Readonly<Record<string, string | undefined>>;
  Object.assign(process.env, environment);

  const options = createDatabaseOptions(process.env);
  const administrator = await createConnection({
    host: options.host,
    password: options.password,
    port: options.port,
    user: options.username,
  });
  const redis = new Redis({
    host: process.env.REDIS_HOST,
    lazyConnect: true,
    maxRetriesPerRequest: 0,
    port: Number(process.env.REDIS_PORT),
  });
  let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
  let migration: DataSource | undefined;
  let databaseCreated = false;

  try {
    await administrator.query(
      `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    databaseCreated = true;
    migration = new DataSource(options);
    await migration.initialize();
    await migration.runMigrations();
    assert.equal(await migration.showMigrations(), false);
    await migration.destroy();
    migration = undefined;

    const { AppModule } = await import('../src/app.module');
    const { configureApiApplication } = await import('../src/bootstrap');
    app = await NestFactory.create(AppModule, { bufferLogs: true });
    configureApiApplication(app);
    await app.listen(0, '127.0.0.1');
    const server = app.getHttpServer() as unknown as {
      address(): string | AddressInfo | null;
    };
    const baseUrl = `http://127.0.0.1:${port(server.address())}`;

    const live = await request<{ status: string }>(baseUrl, 'GET', '/health/live', {
      correlationId: `m14-operations-live-${runNumber}`,
    });
    assert.equal(live.status, 200, live.raw);
    assert.equal(live.body.status, 'UP');
    assert.equal(live.correlationId, `m14-operations-live-${runNumber}`);

    const ready = await request<{ status: string }>(baseUrl, 'GET', '/health/ready', {
      correlationId: `m14-operations-ready-${runNumber}`,
    });
    assert.equal(ready.status, 200, ready.raw);
    assert.equal(ready.body.status, 'READY');

    const adminEmail = `m14-operations-admin-${suffix}@example.test`;
    const userEmail = `m14-operations-user-${suffix}@example.test`;
    const password = 'M14 operations password 123!';
    for (const [index, email, displayName] of [
      [1, adminEmail, 'Operations Admin'],
      [2, userEmail, 'Operations User'],
    ] as const) {
      const registration = await request(baseUrl, 'POST', '/auth/register', {
        body: { displayName, email, password },
        correlationId: `m14-operations-register-${index}-${runNumber}`,
      });
      assert.equal(registration.status, 201, registration.raw);
    }
    await app
      .get(DataSource)
      .query('UPDATE users SET role = ? WHERE email = ?', [UserRole.ADMIN, adminEmail]);

    const login = async (email: string): Promise<Login> => {
      const result = await request<Login>(baseUrl, 'POST', '/auth/login', {
        body: { email, password },
        correlationId: `m14-operations-login-${runNumber}`,
      });
      assert.equal(result.status, 200, result.raw);
      return result.body;
    };
    const admin = await login(adminEmail);
    const user = await login(userEmail);

    const forbidden = await request(baseUrl, 'GET', '/admin/operations', {
      correlationId: `m14-operations-user-${runNumber}`,
      token: user.accessToken,
    });
    assert.equal(forbidden.status, 403, forbidden.raw);

    const provider = app.get(ProviderExecutionService);
    const correlation = app.get(CorrelationContextService);
    let attempts = 0;
    await correlation.run(`m14-provider-retry-${runNumber}`, () =>
      provider.execute(
        {
          baseDelayMs: 1,
          maxAttempts: 3,
          maxDelayMs: 2,
          operation: 'verifier-retry',
          provider: 'M14_VERIFIER',
          timeoutMs: 50,
          totalBudgetMs: 200,
        },
        () => {
          attempts += 1;
          if (attempts < 2) throw new Error('temporary');
          return Promise.resolve('recovered');
        },
        () => ({ code: 'VERIFIER_TRANSIENT', retryable: true }),
      ),
    );
    assert.equal(attempts, 2);
    await assert.rejects(() =>
      correlation.run(`m14-provider-terminal-${runNumber}`, () =>
        provider.execute(
          {
            baseDelayMs: 1,
            maxAttempts: 3,
            maxDelayMs: 2,
            operation: 'verifier-terminal',
            provider: 'M14_VERIFIER',
            timeoutMs: 50,
            totalBudgetMs: 200,
          },
          () => Promise.reject(new Error('terminal')),
          () => ({ code: 'VERIFIER_TERMINAL', retryable: false }),
        ),
      ),
    );

    const deadLetters = app.get(DeadLetterQueueService);
    const deadLetter = {
      correlationId: `m14-dlq-${runNumber}`,
      errorCode: 'VERIFIER_JOB_FAILED',
      failedAt: new Date().toISOString(),
      jobName: 'verifier-job',
      queue: 'verifier-queue',
      replayable: true,
      sourceJobId: `verifier-job-${runNumber}`,
    } as const;
    const firstDlqId = await deadLetters.record(deadLetter);
    const duplicateDlqId = await deadLetters.record(deadLetter);
    assert.equal(duplicateDlqId, firstDlqId);
    assert.equal((await deadLetters.summary()).count, 1);

    const operations = await request<Operations>(baseUrl, 'GET', '/admin/operations?refresh=true', {
      correlationId: `m14-operations-admin-${runNumber}`,
      token: admin.accessToken,
    });
    assert.equal(operations.status, 200, operations.raw);
    assert.equal(operations.body.readiness.status, 'READY');
    assert.equal(operations.body.deadLetters.count, 1);
    assert.ok(operations.body.alerts.some((alert) => alert.code === 'DLQ_verifier-queue'));
    assert.ok(
      operations.body.errors.some(
        (error) =>
          error.errorCode === 'VERIFIER_TERMINAL' &&
          error.correlationId === `m14-provider-terminal-${runNumber}`,
      ),
    );
    assert.ok(operations.body.metrics.some((metric) => metric.name === 'http_requests_total'));
    assert.equal(
      operations.body.metrics.some((metric) =>
        Object.values(metric.labels).some((value) => value.includes(adminEmail)),
      ),
      false,
    );
    assert.equal(
      /password|accessToken|refreshToken|secret/i.test(JSON.stringify(operations.body)),
      false,
    );

    await deadLetters.remove(firstDlqId);
    assert.equal((await deadLetters.summary()).count, 0);
    assert.equal(
      app
        .get(OperationalAlertService)
        .list()
        .find((alert) => alert.code === 'DLQ_verifier-queue')?.state,
      'RESOLVED',
    );

    await app.close();
    app = undefined;
    await redis.connect();
    await Promise.all([
      removeRedisPrefix(redis, queuePrefix),
      removeRedisPrefix(redis, authPrefix),
      removeRedisPrefix(redis, securityPrefix),
    ]);
  } finally {
    await app?.close();
    if (migration?.isInitialized) await migration.destroy();
    if (redis.status === 'ready') await redis.quit();
    else redis.disconnect();
    if (databaseCreated) await administrator.query(`DROP DATABASE IF EXISTS \`${database}\``);
    await administrator.end();
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

async function run(): Promise<void> {
  await runOnce(1);
  await runOnce(2);
  process.stdout.write('M14 operations verifier passed twice with isolated resources.\n');
}

void run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
