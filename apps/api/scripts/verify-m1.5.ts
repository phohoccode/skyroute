import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';

import { NestFactory } from '@nestjs/core';
import { config as loadEnvironmentFile } from 'dotenv';
import { decode, sign } from 'jsonwebtoken';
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
  refreshToken: string;
  user: Readonly<{ id: string }>;
}>;

type CurrentUser = Readonly<{
  createdAt: string;
  displayName: string;
  email: string;
  id: string;
  lastLoginAt: string | null;
  role: string;
  status: string;
  updatedAt: string;
}>;

type HttpResponse<T> = Readonly<{ body: T; headers: Headers; status: number }>;
const secret = 'm1.5-integration-jwt-access-secret-at-least-32-characters';

for (const path of environmentFilePaths)
  loadEnvironmentFile({ path, override: false, quiet: true });

function address(value: string | AddressInfo | null): AddressInfo {
  if (value === null || typeof value === 'string') throw new Error('Expected TCP address');
  return value;
}

async function json<T>(response: Response): Promise<HttpResponse<T>> {
  return { status: response.status, headers: response.headers, body: (await response.json()) as T };
}

function error(
  response: HttpResponse<ApiError>,
  status: number,
  code: string,
  id: string,
  path: string,
): void {
  assert.equal(response.status, status);
  assert.equal(response.body.error.code, code);
  assert.equal(response.body.error.correlationId, id);
  assert.equal(response.headers.get('x-correlation-id'), id);
  assert.equal(response.body.path, path);
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

async function run(): Promise<void> {
  const database = `skyroute_m15_${process.pid}_${Date.now()}`;
  assert.match(database, /^skyroute_m15_\d+_\d+$/);
  const originalDatabase = process.env.DB_DATABASE;
  const originalSecret = process.env.JWT_ACCESS_SECRET;
  process.env.JWT_ACCESS_SECRET = secret;
  const options = createDatabaseOptions(process.env);
  const admin = await createConnection({
    host: options.host,
    port: options.port,
    user: options.username,
    password: options.password,
  });
  let migration: DataSource | undefined;
  let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
  let created = false;
  const logs: string[] = [];
  const stdout = process.stdout.write.bind(process.stdout);
  const stderr = process.stderr.write.bind(process.stderr);
  process.stdout.write = (value: string | Uint8Array): boolean => {
    logs.push(Buffer.from(value).toString());
    return true;
  };
  process.stderr.write = (value: string | Uint8Array): boolean => {
    logs.push(Buffer.from(value).toString());
    return true;
  };

  try {
    await admin.query(
      `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    created = true;
    migration = new DataSource(createDatabaseOptions({ ...process.env, DB_DATABASE: database }));
    await migration.initialize();
    await migration.runMigrations();
    await migration.destroy();
    migration = undefined;
    process.env.DB_DATABASE = database;
    const { AppModule } = await import('../src/app.module');
    const { StructuredLoggerService } =
      await import('../src/common/logging/structured-logger.service');
    app = await NestFactory.create(AppModule, { bufferLogs: true });
    app.useLogger(app.get(StructuredLoggerService));
    app.flushLogs();
    await app.listen(0, '127.0.0.1');
    const server = app.getHttpServer() as unknown as { address(): string | AddressInfo | null };
    const endpoint = `http://127.0.0.1:${address(server.address()).port}`;
    const password = 'M1.5 integration password 123!';
    const changedPassword = 'M1.5 changed password 456!';
    const request = async <T>(
      method: 'GET' | 'PATCH' | 'POST',
      path: string,
      body: Readonly<Record<string, unknown>> | undefined,
      id: string,
      access?: string,
    ): Promise<HttpResponse<T>> =>
      json(
        await fetch(`${endpoint}${path}`, {
          method,
          headers: {
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
            ...(access === undefined ? {} : { authorization: `Bearer ${access}` }),
            'x-correlation-id': id,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    const register = async (email: string) => {
      const response = await request<unknown>(
        'POST',
        '/auth/register',
        { email, password, displayName: 'SkyRoute User' },
        `register-${email}`,
      );
      assert.equal(response.status, 201);
    };
    const login = (email: string, value = password) =>
      request<AuthResponse>('POST', '/auth/login', { email, password: value }, `login-${email}`);
    const me = (access: string | undefined, id: string) =>
      request<CurrentUser>('GET', '/auth/me', undefined, id, access);

    await register('profile@example.com');
    const firstLogin = await login('profile@example.com');
    assert.equal(firstLogin.status, 200);
    const current = await me(firstLogin.body.accessToken, 'me-active');
    assert.equal(current.status, 200);
    assert.equal(current.body.email, 'profile@example.com');
    assert.equal(current.body.displayName, 'SkyRoute User');
    assert.equal(current.body.role, 'USER');
    assert.equal('passwordHash' in current.body, false);
    assert.equal('refreshToken' in current.body, false);
    assert.equal('sid' in current.body, false);

    const updated = await request<CurrentUser>(
      'PATCH',
      '/auth/me',
      { displayName: '  Updated Pilot  ' },
      'profile-update',
      firstLogin.body.accessToken,
    );
    assert.equal(updated.status, 200);
    assert.equal(updated.body.displayName, 'Updated Pilot');
    const databaseName = await app
      .get(DataSource)
      .query<ReadonlyArray<Readonly<{ display_name: string }>>>(
        'SELECT `display_name` FROM `users` WHERE `id` = ?',
        [firstLogin.body.user.id],
      );
    assert.equal(databaseName.at(0)?.display_name, 'Updated Pilot');
    for (const [body, id] of [
      [{}, 'profile-empty'],
      [{ displayName: '   ' }, 'profile-blank'],
      [{ displayName: 'Updated Pilot', role: 'ADMIN' }, 'profile-role'],
      [{ displayName: 'Updated Pilot', status: 'ACTIVE' }, 'profile-status'],
      [{ displayName: 'Updated Pilot', email: 'other@example.com' }, 'profile-email'],
    ] as const) {
      const invalid = await request<ApiError>(
        'PATCH',
        '/auth/me',
        body,
        id,
        firstLogin.body.accessToken,
      );
      error(invalid, 400, 'VALIDATION_ERROR', id, '/auth/me');
    }

    const missing = await me(undefined, 'me-missing');
    error(
      missing as unknown as HttpResponse<ApiError>,
      401,
      'INVALID_ACCESS_TOKEN',
      'me-missing',
      '/auth/me',
    );
    const malformed = await me('not-a-token', 'me-malformed');
    error(
      malformed as unknown as HttpResponse<ApiError>,
      401,
      'INVALID_ACCESS_TOKEN',
      'me-malformed',
      '/auth/me',
    );
    const expired = sign({ role: 'USER', sid: '1' }, secret, {
      algorithm: 'HS256',
      subject: '1',
      expiresIn: -1,
    });
    const expiredMe = await me(expired, 'me-expired');
    error(
      expiredMe as unknown as HttpResponse<ApiError>,
      401,
      'INVALID_ACCESS_TOKEN',
      'me-expired',
      '/auth/me',
    );

    await register('other@example.com');
    const otherLogin = await login('other@example.com');
    const otherPayload = decode(otherLogin.body.accessToken);
    if (
      typeof otherPayload === 'string' ||
      otherPayload === null ||
      typeof otherPayload.sid !== 'string'
    )
      throw new Error('Expected access token sid');
    const mismatched = sign({ role: 'USER', sid: otherPayload.sid }, secret, {
      algorithm: 'HS256',
      subject: firstLogin.body.user.id,
      expiresIn: 900,
    });
    const mismatchedMe = await me(mismatched, 'me-mismatched-session');
    error(
      mismatchedMe as unknown as HttpResponse<ApiError>,
      401,
      'INVALID_ACCESS_TOKEN',
      'me-mismatched-session',
      '/auth/me',
    );

    const logout = await request<Readonly<{ success: boolean }>>(
      'POST',
      '/auth/logout',
      undefined,
      'logout-profile',
      firstLogin.body.accessToken,
    );
    assert.deepEqual(logout.body, { success: true });
    const afterLogout = await me(firstLogin.body.accessToken, 'me-after-logout');
    error(
      afterLogout as unknown as HttpResponse<ApiError>,
      401,
      'INVALID_ACCESS_TOKEN',
      'me-after-logout',
      '/auth/me',
    );

    const secondLogin = await login('profile@example.com');
    const change = await request<Readonly<{ success: boolean }>>(
      'POST',
      '/auth/change-password',
      { currentPassword: password, newPassword: changedPassword },
      'change-password-regression',
      secondLogin.body.accessToken,
    );
    assert.deepEqual(change.body, { success: true });
    const afterChange = await me(secondLogin.body.accessToken, 'me-after-password-change');
    error(
      afterChange as unknown as HttpResponse<ApiError>,
      401,
      'INVALID_ACCESS_TOKEN',
      'me-after-password-change',
      '/auth/me',
    );
    const changedLogin = await login('profile@example.com', changedPassword);
    assert.equal(changedLogin.status, 200);

    await app
      .get(DataSource)
      .query('UPDATE `users` SET `status` = ? WHERE `email` = ?', [
        'LOCKED',
        'profile@example.com',
      ]);
    const lockedMe = await me(changedLogin.body.accessToken, 'me-locked');
    error(
      lockedMe as unknown as HttpResponse<ApiError>,
      403,
      'ACCOUNT_LOCKED',
      'me-locked',
      '/auth/me',
    );
    await register('archived@example.com');
    const archivedLogin = await login('archived@example.com');
    await app
      .get(DataSource)
      .query('UPDATE `users` SET `status` = ? WHERE `email` = ?', [
        'ARCHIVED',
        'archived@example.com',
      ]);
    const archivedUpdate = await request<ApiError>(
      'PATCH',
      '/auth/me',
      { displayName: 'No update' },
      'profile-archived',
      archivedLogin.body.accessToken,
    );
    error(archivedUpdate, 403, 'ACCOUNT_ARCHIVED', 'profile-archived', '/auth/me');

    const health = await fetch(`${endpoint}/health`);
    assert.equal(health.status, 200);
    const joinedLogs = logs.join('');
    for (const sensitive of [
      password,
      changedPassword,
      firstLogin.body.accessToken,
      firstLogin.body.refreshToken,
      tokenHash(firstLogin.body.refreshToken),
    ])
      assert.equal(joinedLogs.includes(sensitive), false);
  } finally {
    process.stdout.write = stdout;
    process.stderr.write = stderr;
    if (app !== undefined) await app.close();
    if (migration?.isInitialized) await migration.destroy();
    if (created) await admin.query(`DROP DATABASE \`${database}\``);
    await admin.end();
    if (originalDatabase === undefined) delete process.env.DB_DATABASE;
    else process.env.DB_DATABASE = originalDatabase;
    if (originalSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = originalSecret;
  }
}

run()
  .then(() => process.stdout.write('M1.5 profile verification passed.\n'))
  .catch((value: unknown) => {
    process.stderr.write(`${String(value)}\n`);
    process.exitCode = 1;
  });
