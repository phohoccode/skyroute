import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';

import { NestFactory } from '@nestjs/core';
import { config as loadEnvironmentFile } from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { OwnershipPolicyService } from '../src/common/policies/ownership-policy.service';
import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';
import { UserRole } from '../src/modules/users/entities/user.enums';

type ApiError = Readonly<{
  error: Readonly<{ code: string; correlationId: string }>;
  path: string;
  success: false;
}>;

type AuthenticationResponse = Readonly<{
  accessToken: string;
  refreshToken: string;
  user: Readonly<{ id: string; role: UserRole }>;
}>;

type HttpResponse<T> = Readonly<{ body: T; headers: Headers; status: number }>;

const accessSecret = 'm1.6-integration-jwt-access-secret-at-least-32-characters';

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

function getAddress(value: string | AddressInfo | null): AddressInfo {
  if (value === null || typeof value === 'string') {
    throw new Error('Expected a TCP address from the Nest test app');
  }

  return value;
}

async function json<T>(response: Response): Promise<HttpResponse<T>> {
  return { body: (await response.json()) as T, headers: response.headers, status: response.status };
}

function assertError(
  response: HttpResponse<ApiError>,
  status: number,
  code: string,
  correlationId: string,
  path: string,
): void {
  assert.equal(response.status, status);
  assert.equal(response.body.success, false);
  assert.equal(response.body.error.code, code);
  assert.equal(response.body.error.correlationId, correlationId);
  assert.equal(response.headers.get('x-correlation-id'), correlationId);
  assert.equal(response.body.path, path);
}

async function run(): Promise<void> {
  const database = `skyroute_m16_${process.pid}_${Date.now()}`;
  assert.match(database, /^skyroute_m16_\d+_\d+$/);
  const originalDatabase = process.env.DB_DATABASE;
  const originalAccessSecret = process.env.JWT_ACCESS_SECRET;
  process.env.JWT_ACCESS_SECRET = accessSecret;
  const options = createDatabaseOptions(process.env);
  const administrator = await createConnection({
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
    await administrator.query(
      `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    created = true;
    migration = new DataSource(createDatabaseOptions({ ...process.env, DB_DATABASE: database }));
    await migration.initialize();
    await migration.runMigrations();
    assert.equal(await migration.showMigrations(), false);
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
    const endpoint = `http://127.0.0.1:${getAddress(server.address()).port}`;
    const password = 'M1.6 integration password 123!';
    const changedPassword = 'M1.6 changed password 456!';
    const request = async <T>(
      method: 'GET' | 'PATCH' | 'POST',
      path: string,
      body: Readonly<Record<string, unknown>> | undefined,
      correlationId: string,
      accessToken?: string,
    ): Promise<HttpResponse<T>> =>
      json(
        await fetch(`${endpoint}${path}`, {
          method,
          headers: {
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
            ...(accessToken === undefined ? {} : { authorization: `Bearer ${accessToken}` }),
            'x-correlation-id': correlationId,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    const register = async (email: string, displayName: string): Promise<void> => {
      const response = await request<unknown>(
        'POST',
        '/auth/register',
        { displayName, email, password },
        `register-${email}`,
      );
      assert.equal(response.status, 201);
    };
    const login = (email: string, value = password) =>
      request<AuthenticationResponse>(
        'POST',
        '/auth/login',
        { email, password: value },
        `login-${email}`,
      );

    const health = await fetch(`${endpoint}/health`);
    assert.equal(health.status, 200);
    await register('user@example.com', 'SkyRoute User');
    const userLogin = await login('user@example.com');
    assert.equal(userLogin.status, 200);
    assert.equal(userLogin.body.user.role, UserRole.USER);

    const refreshed = await request<AuthenticationResponse>(
      'POST',
      '/auth/refresh',
      { refreshToken: userLogin.body.refreshToken },
      'public-refresh',
    );
    assert.equal(refreshed.status, 200);
    const missingAccess = await request<ApiError>(
      'GET',
      '/auth/me',
      undefined,
      'me-missing-access',
    );
    assertError(missingAccess, 401, 'INVALID_ACCESS_TOKEN', 'me-missing-access', '/auth/me');
    const current = await request<Readonly<{ displayName: string }>>(
      'GET',
      '/auth/me',
      undefined,
      'me-active',
      refreshed.body.accessToken,
    );
    assert.equal(current.status, 200);
    const update = await request<Readonly<{ displayName: string }>>(
      'PATCH',
      '/auth/me',
      { displayName: 'Guarded User' },
      'me-update',
      refreshed.body.accessToken,
    );
    assert.equal(update.status, 200);
    assert.equal(update.body.displayName, 'Guarded User');

    const logout = await request<Readonly<{ success: boolean }>>(
      'POST',
      '/auth/logout',
      undefined,
      'logout-first',
      refreshed.body.accessToken,
    );
    assert.deepEqual(logout.body, { success: true });
    const repeatedLogout = await request<Readonly<{ success: boolean }>>(
      'POST',
      '/auth/logout',
      undefined,
      'logout-repeat',
      refreshed.body.accessToken,
    );
    assert.deepEqual(repeatedLogout.body, { success: true });
    const afterLogout = await request<ApiError>(
      'GET',
      '/auth/me',
      undefined,
      'me-after-logout',
      refreshed.body.accessToken,
    );
    assertError(afterLogout, 401, 'INVALID_ACCESS_TOKEN', 'me-after-logout', '/auth/me');

    const secondLogin = await login('user@example.com');
    const passwordChange = await request<Readonly<{ success: boolean }>>(
      'POST',
      '/auth/change-password',
      { currentPassword: password, newPassword: changedPassword },
      'change-password',
      secondLogin.body.accessToken,
    );
    assert.deepEqual(passwordChange.body, { success: true });
    const afterPasswordChange = await request<ApiError>(
      'GET',
      '/auth/me',
      undefined,
      'me-after-password-change',
      secondLogin.body.accessToken,
    );
    assertError(
      afterPasswordChange,
      401,
      'INVALID_ACCESS_TOKEN',
      'me-after-password-change',
      '/auth/me',
    );
    assert.equal((await login('user@example.com', changedPassword)).status, 200);

    await register('admin@example.com', 'SkyRoute Admin');
    await app
      .get(DataSource)
      .query('UPDATE `users` SET `role` = ? WHERE `email` = ?', [
        UserRole.ADMIN,
        'admin@example.com',
      ]);
    const adminLogin = await login('admin@example.com');
    assert.equal(adminLogin.body.user.role, UserRole.ADMIN);
    const policy = app.get(OwnershipPolicyService);
    assert.equal(
      policy.canAccess(
        { userId: adminLogin.body.user.id, sessionId: 'test-session', role: UserRole.ADMIN },
        { ownerId: userLogin.body.user.id },
        { allowAdminBypass: true },
      ),
      true,
    );
    assert.equal(
      policy.canAccess(
        { userId: userLogin.body.user.id, sessionId: 'test-session', role: UserRole.USER },
        { ownerId: adminLogin.body.user.id },
      ),
      false,
    );

    const storedTokenHash = createHash('sha256').update(userLogin.body.refreshToken).digest('hex');
    const joinedLogs = logs.join('');
    for (const sensitive of [
      password,
      changedPassword,
      refreshed.body.accessToken,
      userLogin.body.refreshToken,
      storedTokenHash,
    ]) {
      assert.equal(joinedLogs.includes(sensitive), false);
    }
  } finally {
    process.stdout.write = stdout;
    process.stderr.write = stderr;
    if (app !== undefined) await app.close();
    if (migration?.isInitialized) await migration.destroy();
    if (created) await administrator.query(`DROP DATABASE \`${database}\``);
    await administrator.end();
    if (originalDatabase === undefined) delete process.env.DB_DATABASE;
    else process.env.DB_DATABASE = originalDatabase;
    if (originalAccessSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = originalAccessSecret;
  }
}

run()
  .then(() => process.stdout.write('M1.6 authorization verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    process.exitCode = 1;
  });
