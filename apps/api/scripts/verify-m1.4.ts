import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';

import { NestFactory } from '@nestjs/core';
import { compare } from 'bcryptjs';
import { config as loadEnvironmentFile } from 'dotenv';
import { sign } from 'jsonwebtoken';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';

type ApiErrorResponse = Readonly<{
  error: Readonly<{ code: string; correlationId: string }>;
  path: string;
  success: false;
}>;

type AuthenticationResponse = Readonly<{
  accessToken: string;
  refreshToken: string;
  user: Readonly<{ id: string }>;
}>;

type HttpResponse<T> = Readonly<{
  body: T;
  headers: Headers;
  status: number;
}>;

type SessionRow = Readonly<{
  revoked_at: Date | null;
  token_hash: string;
}>;

const jwtAccessSecret = 'm1.4-integration-jwt-access-secret-at-least-32-characters';

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

function asAddressInfo(address: string | AddressInfo | null): AddressInfo {
  if (address === null || typeof address === 'string') {
    throw new Error('Nest test app did not provide a TCP address');
  }

  return address;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

async function readJson<T>(response: Response): Promise<HttpResponse<T>> {
  return { status: response.status, headers: response.headers, body: (await response.json()) as T };
}

function assertError(
  response: HttpResponse<ApiErrorResponse>,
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

async function runVerification(): Promise<void> {
  const temporaryDatabase = `skyroute_m14_${process.pid}_${Date.now()}`;
  assert.match(temporaryDatabase, /^skyroute_m14_\d+_\d+$/);

  const originalDatabase = process.env.DB_DATABASE;
  const originalJwtAccessSecret = process.env.JWT_ACCESS_SECRET;
  process.env.JWT_ACCESS_SECRET = jwtAccessSecret;
  const databaseOptions = createDatabaseOptions(process.env);
  const administrationConnection = await createConnection({
    host: databaseOptions.host,
    port: databaseOptions.port,
    user: databaseOptions.username,
    password: databaseOptions.password,
  });
  let migrationDataSource: DataSource | undefined;
  let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
  let databaseCreated = false;
  const output: string[] = [];
  const originalStdoutWrite = process.stdout.write.bind(process.stdout);
  const originalStderrWrite = process.stderr.write.bind(process.stderr);

  process.stdout.write = (chunk: string | Uint8Array): boolean => {
    output.push(Buffer.from(chunk).toString());
    return true;
  };
  process.stderr.write = (chunk: string | Uint8Array): boolean => {
    output.push(Buffer.from(chunk).toString());
    return true;
  };

  try {
    await administrationConnection.query(
      `CREATE DATABASE \`${temporaryDatabase}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    databaseCreated = true;
    migrationDataSource = new DataSource(
      createDatabaseOptions({ ...process.env, DB_DATABASE: temporaryDatabase }),
    );
    await migrationDataSource.initialize();
    await migrationDataSource.runMigrations();
    assert.equal(await migrationDataSource.showMigrations(), false);
    await migrationDataSource.destroy();
    migrationDataSource = undefined;

    process.env.DB_DATABASE = temporaryDatabase;
    const { AppModule } = await import('../src/app.module');
    const { StructuredLoggerService } =
      await import('../src/common/logging/structured-logger.service');
    app = await NestFactory.create(AppModule, { bufferLogs: true });
    app.useLogger(app.get(StructuredLoggerService));
    app.flushLogs();
    await app.listen(0, '127.0.0.1');
    const server = app.getHttpServer() as unknown as { address(): string | AddressInfo | null };
    const endpoint = `http://127.0.0.1:${asAddressInfo(server.address()).port}`;
    const password = 'M1.4 integration password 123!';
    const newPassword = 'M1.4 changed password 456!';
    const request = async <T>(
      path: string,
      body: Readonly<Record<string, unknown>> | undefined,
      correlationId: string,
      accessToken?: string,
    ): Promise<HttpResponse<T>> =>
      readJson(
        await fetch(`${endpoint}${path}`, {
          method: 'POST',
          headers: {
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
            ...(accessToken === undefined ? {} : { authorization: `Bearer ${accessToken}` }),
            'x-correlation-id': correlationId,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    const register = async (email: string): Promise<void> => {
      const response = await request<unknown>(
        '/auth/register',
        { email, password, displayName: email },
        `register-${email}`,
      );
      assert.equal(response.status, 201);
    };
    const login = (email: string, value = password) =>
      request<AuthenticationResponse>('/auth/login', { email, password: value }, `login-${email}`);

    await register('logout@example.com');
    const logoutLogin = await login('logout@example.com');
    assert.equal(logoutLogin.status, 200);
    const logout = await request<Readonly<{ success: boolean }>>(
      '/auth/logout',
      undefined,
      'logout-first',
      logoutLogin.body.accessToken,
    );
    assert.deepEqual(logout.body, { success: true });
    assert.equal(logout.status, 200);
    const loggedOutSession = await app
      .get(DataSource)
      .query<ReadonlyArray<SessionRow>>(
        'SELECT `token_hash`, `revoked_at` FROM `refresh_token_sessions` WHERE `token_hash` = ?',
        [hashToken(logoutLogin.body.refreshToken)],
      );
    assert.notEqual(loggedOutSession.at(0)?.revoked_at, null);
    const refreshAfterLogout = await request<ApiErrorResponse>(
      '/auth/refresh',
      { refreshToken: logoutLogin.body.refreshToken },
      'refresh-after-logout',
    );
    assertError(
      refreshAfterLogout,
      401,
      'REFRESH_TOKEN_REVOKED',
      'refresh-after-logout',
      '/auth/refresh',
    );
    const repeatedLogout = await request<Readonly<{ success: boolean }>>(
      '/auth/logout',
      undefined,
      'logout-repeat',
      logoutLogin.body.accessToken,
    );
    assert.deepEqual(repeatedLogout.body, { success: true });
    assert.equal(repeatedLogout.status, 200);

    const invalidAccess = await request<ApiErrorResponse>(
      '/auth/logout',
      undefined,
      'logout-invalid-access',
      'not-a-jwt',
    );
    assertError(
      invalidAccess,
      401,
      'INVALID_ACCESS_TOKEN',
      'logout-invalid-access',
      '/auth/logout',
    );
    const expiredAccess = sign({ role: 'USER', sid: '1' }, jwtAccessSecret, {
      algorithm: 'HS256',
      subject: '1',
      expiresIn: -1,
    });
    const expiredLogout = await request<ApiErrorResponse>(
      '/auth/logout',
      undefined,
      'logout-expired-access',
      expiredAccess,
    );
    assertError(
      expiredLogout,
      401,
      'INVALID_ACCESS_TOKEN',
      'logout-expired-access',
      '/auth/logout',
    );

    await register('concurrent@example.com');
    const concurrentLogin = await login('concurrent@example.com');
    const concurrentLogout = await Promise.all([
      request<Readonly<{ success: boolean }>>(
        '/auth/logout',
        undefined,
        'logout-concurrent-one',
        concurrentLogin.body.accessToken,
      ),
      request<Readonly<{ success: boolean }>>(
        '/auth/logout',
        undefined,
        'logout-concurrent-two',
        concurrentLogin.body.accessToken,
      ),
    ]);
    assert.deepEqual(
      concurrentLogout.map((response) => response.status),
      [200, 200],
    );

    await register('change@example.com');
    const firstLogin = await login('change@example.com');
    const secondLogin = await login('change@example.com');
    const passwordChange = await request<Readonly<{ success: boolean }>>(
      '/auth/change-password',
      { currentPassword: password, newPassword },
      'change-password-success',
      firstLogin.body.accessToken,
    );
    assert.deepEqual(passwordChange.body, { success: true });
    assert.equal(passwordChange.status, 200);
    const changedUser = await app
      .get(DataSource)
      .query<ReadonlyArray<Readonly<{ password_hash: string }>>>(
        'SELECT `password_hash` FROM `users` WHERE `email` = ?',
        ['change@example.com'],
      );
    assert.equal(await compare(newPassword, changedUser.at(0)?.password_hash ?? ''), true);
    assert.equal(await compare(password, changedUser.at(0)?.password_hash ?? ''), false);
    const activeChangedSessions = await app
      .get(DataSource)
      .query<ReadonlyArray<SessionRow>>(
        'SELECT `token_hash`, `revoked_at` FROM `refresh_token_sessions` WHERE `user_id` = ?',
        [firstLogin.body.user.id],
      );
    assert.equal(
      activeChangedSessions.every((session) => session.revoked_at !== null),
      true,
    );
    const oldRefresh = await request<ApiErrorResponse>(
      '/auth/refresh',
      { refreshToken: secondLogin.body.refreshToken },
      'refresh-after-password-change',
    );
    assertError(
      oldRefresh,
      401,
      'REFRESH_TOKEN_REVOKED',
      'refresh-after-password-change',
      '/auth/refresh',
    );
    const oldPasswordLogin = await request<ApiErrorResponse>(
      '/auth/login',
      { email: 'change@example.com', password },
      'login-old-password',
    );
    assertError(oldPasswordLogin, 401, 'INVALID_CREDENTIALS', 'login-old-password', '/auth/login');
    const newPasswordLogin = await login('change@example.com', newPassword);
    assert.equal(newPasswordLogin.status, 200);

    const wrongCurrentPassword = await request<ApiErrorResponse>(
      '/auth/change-password',
      { currentPassword: password, newPassword: 'Another valid password 789!' },
      'change-password-wrong-current',
      newPasswordLogin.body.accessToken,
    );
    assertError(
      wrongCurrentPassword,
      400,
      'INVALID_CURRENT_PASSWORD',
      'change-password-wrong-current',
      '/auth/change-password',
    );
    const reusedPassword = await request<ApiErrorResponse>(
      '/auth/change-password',
      { currentPassword: newPassword, newPassword },
      'change-password-reuse',
      newPasswordLogin.body.accessToken,
    );
    assertError(
      reusedPassword,
      400,
      'PASSWORD_REUSE_NOT_ALLOWED',
      'change-password-reuse',
      '/auth/change-password',
    );
    const invalidNewPassword = await request<ApiErrorResponse>(
      '/auth/change-password',
      { currentPassword: newPassword, newPassword: 'short' },
      'change-password-validation',
      newPasswordLogin.body.accessToken,
    );
    assertError(
      invalidNewPassword,
      400,
      'VALIDATION_ERROR',
      'change-password-validation',
      '/auth/change-password',
    );

    await register('rollback@example.com');
    const rollbackLogin = await login('rollback@example.com');
    const beforeRollback = await app
      .get(DataSource)
      .query<ReadonlyArray<Readonly<{ password_hash: string }>>>(
        'SELECT `password_hash` FROM `users` WHERE `email` = ?',
        ['rollback@example.com'],
      );
    await app.get(DataSource).query(`
      CREATE TRIGGER \`m14_fail_revoke\`
      BEFORE UPDATE ON \`refresh_token_sessions\`
      FOR EACH ROW
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'M1.4 rollback verification'
    `);
    const failedChange = await request<ApiErrorResponse>(
      '/auth/change-password',
      { currentPassword: password, newPassword: 'Rollback changed password 456!' },
      'change-password-rollback',
      rollbackLogin.body.accessToken,
    );
    assert.equal(failedChange.status, 500);
    await app.get(DataSource).query('DROP TRIGGER `m14_fail_revoke`');
    const afterRollback = await app
      .get(DataSource)
      .query<ReadonlyArray<Readonly<{ password_hash: string }>>>(
        'SELECT `password_hash` FROM `users` WHERE `email` = ?',
        ['rollback@example.com'],
      );
    assert.equal(afterRollback.at(0)?.password_hash, beforeRollback.at(0)?.password_hash);
    const rollbackSessions = await app
      .get(DataSource)
      .query<ReadonlyArray<SessionRow>>(
        'SELECT `token_hash`, `revoked_at` FROM `refresh_token_sessions` WHERE `token_hash` = ?',
        [hashToken(rollbackLogin.body.refreshToken)],
      );
    assert.equal(rollbackSessions.at(0)?.revoked_at, null);

    await register('locked-change@example.com');
    const lockedLogin = await login('locked-change@example.com');
    await app
      .get(DataSource)
      .query('UPDATE `users` SET `status` = ? WHERE `email` = ?', [
        'LOCKED',
        'locked-change@example.com',
      ]);
    const lockedChange = await request<ApiErrorResponse>(
      '/auth/change-password',
      { currentPassword: password, newPassword },
      'change-password-locked',
      lockedLogin.body.accessToken,
    );
    assertError(
      lockedChange,
      403,
      'ACCOUNT_LOCKED',
      'change-password-locked',
      '/auth/change-password',
    );

    const health = await fetch(`${endpoint}/health`);
    assert.equal(health.status, 200);
    const logs = output.join('');
    for (const sensitiveValue of [
      password,
      newPassword,
      firstLogin.body.accessToken,
      firstLogin.body.refreshToken,
      secondLogin.body.refreshToken,
    ]) {
      assert.equal(logs.includes(sensitiveValue), false);
    }
  } finally {
    process.stdout.write = originalStdoutWrite;
    process.stderr.write = originalStderrWrite;
    if (app !== undefined) {
      await app.close();
    }
    if (migrationDataSource?.isInitialized) {
      await migrationDataSource.destroy();
    }
    if (databaseCreated) {
      await administrationConnection.query(`DROP DATABASE \`${temporaryDatabase}\``);
    }
    await administrationConnection.end();
    if (originalDatabase === undefined) {
      delete process.env.DB_DATABASE;
    } else {
      process.env.DB_DATABASE = originalDatabase;
    }
    if (originalJwtAccessSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = originalJwtAccessSecret;
    }
  }
}

runVerification()
  .then(() => {
    process.stdout.write('M1.4 logout and password-change verification passed.\n');
  })
  .catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    process.exitCode = 1;
  });
