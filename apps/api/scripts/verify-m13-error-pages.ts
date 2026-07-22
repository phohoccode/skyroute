import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';

import { NestFactory } from '@nestjs/core';
import { config as loadEnvironmentFile } from 'dotenv';
import Redis from 'ioredis';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { FlightPlanStatus } from '../src/modules/flight-plans/entities/flight-plan.enums';
import { FlightPlan } from '../src/modules/flight-plans/entities/flight-plan.entity';
import {
  BatteryStatus,
  UserDroneStatus,
} from '../src/modules/user-drones/entities/user-drone.enums';
import { Battery } from '../src/modules/user-drones/entities/battery.entity';
import { UserDrone } from '../src/modules/user-drones/entities/user-drone.entity';
import { UserRole } from '../src/modules/users/entities/user.enums';

type AuthenticationResponse = Readonly<{
  accessToken: string;
  user: Readonly<{ id: string; role: UserRole }>;
}>;

type ErrorEnvelope = Readonly<{
  error: Readonly<{ code: string; correlationId: string; message: string }>;
  success: false;
}>;

type HttpResponse<T> = Readonly<{ body: T; raw: string; status: number }>;

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

function addressPort(value: string | AddressInfo | null): number {
  if (value === null || typeof value === 'string') throw new Error('Expected a TCP address');
  return value.port;
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolvePromise);
  });
  const port = addressPort(server.address());
  await new Promise<void>((resolvePromise, reject) =>
    server.close((error) => (error ? reject(error) : resolvePromise())),
  );
  return port;
}

async function waitForWeb(endpoint: string, child: ChildProcess): Promise<void> {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Next exited with code ${child.exitCode}`);
    try {
      const response = await fetch(endpoint);
      if (response.status < 500) return;
    } catch {
      // The production server may still be binding its port.
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 250));
  }
  throw new Error('Next production server did not become ready');
}

async function stopProcess(child: ChildProcess | undefined): Promise<void> {
  if (child === undefined || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([
    new Promise<void>((resolvePromise) => child.once('exit', () => resolvePromise())),
    new Promise<void>((resolvePromise) => setTimeout(resolvePromise, 5_000)),
  ]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

async function run(): Promise<void> {
  const database = `skyroute_m13_errors_${process.pid}_${Date.now()}`;
  assert.match(database, /^skyroute_m13_errors_\d+_\d+$/);
  const environmentKeys = [
    'ANALYSIS_WORKER_ENABLED',
    'AUTH_RATE_LIMIT_KEY_PREFIX',
    'DB_DATABASE',
    'FLIGHT_LOG_PROCESSING_WORKER_ENABLED',
    'JWT_ACCESS_SECRET',
  ] as const;
  const originalEnvironment = Object.fromEntries(
    environmentKeys.map((key) => [key, process.env[key]]),
  ) as Record<(typeof environmentKeys)[number], string | undefined>;
  const rateLimitPrefix = `skyroute:m13-errors:${process.pid}:${Date.now()}`;
  process.env.ANALYSIS_WORKER_ENABLED = 'false';
  process.env.AUTH_RATE_LIMIT_KEY_PREFIX = rateLimitPrefix;
  process.env.FLIGHT_LOG_PROCESSING_WORKER_ENABLED = 'false';
  process.env.JWT_ACCESS_SECRET = 'm13-error-verifier-access-secret-at-least-32-characters';

  const options = createDatabaseOptions(process.env);
  const administrator = await createConnection({
    host: options.host,
    password: options.password,
    port: options.port,
    user: options.username,
  });
  let api: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
  let migration: DataSource | undefined;
  let nextProcess: ChildProcess | undefined;
  let created = false;
  let nextOutput = '';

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
    const { StructuredLoggerService } =
      await import('../src/common/logging/structured-logger.service');
    api = await NestFactory.create(AppModule, { bufferLogs: true });
    api.useLogger(api.get(StructuredLoggerService));
    api.flushLogs();
    await api.listen(0, '127.0.0.1');
    const server = api.getHttpServer() as unknown as { address(): string | AddressInfo | null };
    const apiEndpoint = `http://127.0.0.1:${addressPort(server.address())}`;
    const dataSource = api.get(DataSource);
    const password = 'M13 error verifier password 123!';

    const request = async <T>(
      method: 'GET' | 'POST',
      path: string,
      body?: Readonly<Record<string, unknown>>,
      token?: string,
    ): Promise<HttpResponse<T>> => {
      const response = await fetch(`${apiEndpoint}${path}`, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
          'x-correlation-id': `m13-error-${method}-${path}`,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const raw = await response.text();
      return { body: JSON.parse(raw) as T, raw, status: response.status };
    };
    const register = async (email: string, displayName: string): Promise<string> => {
      const response = await request<Readonly<{ id: string }>>('POST', '/auth/register', {
        displayName,
        email,
        password,
      });
      assert.equal(response.status, 201);
      return response.body.id;
    };
    const login = async (email: string): Promise<AuthenticationResponse> => {
      const response = await request<AuthenticationResponse>('POST', '/auth/login', {
        email,
        password,
      });
      assert.equal(response.status, 200);
      return response.body;
    };

    const ownerId = await register('m13-errors-owner@example.test', 'Error Owner');
    await register('m13-errors-user@example.test', 'Error User');
    const adminId = await register('m13-errors-admin@example.test', 'Error Admin');
    await dataSource.query('UPDATE users SET role = ? WHERE id = ?', [UserRole.ADMIN, adminId]);
    const [owner, user, admin] = await Promise.all([
      login('m13-errors-owner@example.test'),
      login('m13-errors-user@example.test'),
      login('m13-errors-admin@example.test'),
    ]);
    assert.equal(admin.user.role, UserRole.ADMIN);

    const drone = await dataSource.getRepository(UserDrone).save(
      dataSource.getRepository(UserDrone).create({
        archivedAt: null,
        customSpecs: {
          cruiseSpeedMps: 12,
          maxSpeedMps: 18,
          maxWindSpeedMps: 10,
          nominalFlightMinutes: 30,
          weightKg: 1.2,
        },
        displayName: 'Private verifier drone',
        droneModel: null,
        droneModelId: null,
        isCustomConfiguration: true,
        ownerId,
        status: UserDroneStatus.ACTIVE,
      }),
    );
    const battery = await dataSource.getRepository(Battery).save(
      dataSource.getRepository(Battery).create({
        archivedAt: null,
        capacity: '5000.000',
        cycleCount: 1,
        healthPercent: '100.00',
        name: 'Private verifier battery',
        status: BatteryStatus.ACTIVE,
        userDroneId: drone.id,
      }),
    );
    const foreignPlan = await dataSource.getRepository(FlightPlan).save(
      dataSource.getRepository(FlightPlan).create({
        archivedAt: null,
        batteryId: battery.id,
        name: 'Ownership-hidden verifier plan',
        ownerId,
        reservePercent: '20.00',
        routeGeometry: null,
        routeVersion: 0,
        scheduledAt: new Date(Date.now() + 86_400_000),
        status: FlightPlanStatus.DRAFT,
        userDroneId: drone.id,
      }),
    );

    const anonymous = await request<ErrorEnvelope>('GET', '/dashboard');
    const userAdmin = await request<ErrorEnvelope>(
      'GET',
      '/admin/users',
      undefined,
      user.accessToken,
    );
    const missingAdmin = await request<ErrorEnvelope>(
      'GET',
      '/admin/users/999999999999',
      undefined,
      admin.accessToken,
    );
    const foreignOwned = await request<ErrorEnvelope>(
      'GET',
      `/flight-plans/${foreignPlan.id}`,
      undefined,
      user.accessToken,
    );
    assert.equal(anonymous.status, 401);
    assert.equal(userAdmin.status, 403);
    assert.equal(missingAdmin.status, 404);
    assert.equal(foreignOwned.status, 404);
    for (const response of [anonymous, userAdmin, missingAdmin, foreignOwned]) {
      assert.equal(response.body.success, false);
      assert.ok(response.body.error.code);
      assert.ok(response.body.error.correlationId);
      for (const forbidden of [
        'password',
        'accessToken',
        'refreshToken',
        'stack',
        'Ownership-hidden',
      ]) {
        assert.equal(response.raw.includes(forbidden), false, forbidden);
      }
    }
    const ownerPlan = await request<unknown>(
      'GET',
      `/flight-plans/${foreignPlan.id}`,
      undefined,
      owner.accessToken,
    );
    assert.equal(ownerPlan.status, 200);

    const webPort = await freePort();
    const webRoot = resolve(process.cwd(), '../web');
    const nextBinary = resolve(webRoot, 'node_modules/next/dist/bin/next');
    nextProcess = spawn(
      process.execPath,
      [nextBinary, 'start', webRoot, '--hostname', '127.0.0.1', '--port', String(webPort)],
      { env: { ...process.env, NODE_ENV: 'production' }, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const collectOutput = (chunk: Buffer) => {
      nextOutput = `${nextOutput}${chunk.toString()}`.slice(-20_000);
    };
    nextProcess.stdout?.on('data', collectOutput);
    nextProcess.stderr?.on('data', collectOutput);
    const webEndpoint = `http://127.0.0.1:${webPort}`;
    await waitForWeb(webEndpoint, nextProcess);

    const unknownWeb = await fetch(`${webEndpoint}/m13-error-verifier-missing`);
    const unknownBody = await unknownWeb.text();
    assert.equal(unknownWeb.status, 404);
    assert.match(unknownBody, /404|Page not found/i);
    for (const path of ['/forbidden', '/dashboard', '/admin']) {
      const response = await fetch(`${webEndpoint}${path}`, { redirect: 'manual' });
      assert.ok(response.status >= 200 && response.status < 400, `${path}: ${response.status}`);
      const body = await response.text();
      assert.equal(body.includes('M13_STACK_FIXTURE'), false);
      assert.equal(body.includes('raw startup failure'), false);
    }
    assert.equal(nextOutput.includes('M13_STACK_FIXTURE'), false);
  } finally {
    await stopProcess(nextProcess);
    if (api !== undefined) await api.close();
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
    for (const key of environmentKeys) {
      const original = originalEnvironment[key];
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    }
  }
}

run()
  .then(() => process.stdout.write('M13 error pages verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    process.exitCode = 1;
  });
