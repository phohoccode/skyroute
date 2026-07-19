import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { AddressInfo } from 'node:net';

import { NestFactory } from '@nestjs/core';
import { compare } from 'bcryptjs';
import { config as loadEnvironmentFile } from 'dotenv';
import { verify as verifyJwt, type JwtPayload } from 'jsonwebtoken';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../src/config/environment';
import { createDatabaseOptions } from '../src/database/database.config';

type ApiErrorResponse = Readonly<{
  error: Readonly<{
    code: string;
    correlationId: string;
    details: readonly string[];
    message: string;
  }>;
  path: string;
  success: false;
  timestamp: string;
}>;

type AuthenticationResponse = Readonly<{
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  tokenType: string;
  user: Readonly<{
    displayName: string;
    email: string;
    id: string;
    role: string;
    status: string;
  }>;
}>;

type HttpResponse<T> = Readonly<{
  body: T;
  headers: Headers;
  status: number;
}>;

type SessionRow = Readonly<{
  expires_at: Date;
  id: string;
  revoked_at: Date | null;
  token_hash: string;
  user_id: string;
}>;

type UserRow = Readonly<{
  last_login_at: Date | null;
  password_hash: string;
}>;

const jwtAccessSecret = 'm1.3-integration-jwt-access-secret-at-least-32-characters';

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

function asAddressInfo(address: string | AddressInfo | null): AddressInfo {
  if (address === null || typeof address === 'string') {
    throw new Error('Nest test app did not provide a TCP address');
  }

  return address;
}

function hashRefreshToken(refreshToken: string): string {
  return createHash('sha256').update(refreshToken).digest('hex');
}

async function readJson<T>(response: Response): Promise<HttpResponse<T>> {
  return {
    status: response.status,
    headers: response.headers,
    body: (await response.json()) as T,
  };
}

function assertApiError(
  response: HttpResponse<ApiErrorResponse>,
  code: string,
  correlationId: string,
  path: string,
): void {
  assert.equal(response.body.success, false);
  assert.equal(response.body.error.code, code);
  assert.equal(response.body.error.correlationId, correlationId);
  assert.equal(response.headers.get('x-correlation-id'), correlationId);
  assert.equal(response.body.path, path);
}

function assertAuthenticationResponse(response: AuthenticationResponse): void {
  assert.equal(response.tokenType, 'Bearer');
  assert.equal(response.expiresIn, 900);
  assert.match(response.accessToken, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.match(response.refreshToken, /^[A-Za-z0-9_-]{64}$/);
  assert.equal('passwordHash' in response, false);
  assert.equal('tokenHash' in response, false);
  assert.equal('session' in response, false);
}

async function runVerification(): Promise<void> {
  const temporaryDatabase = `skyroute_m13_${process.pid}_${Date.now()}`;
  assert.match(temporaryDatabase, /^skyroute_m13_\d+_\d+$/);

  const originalDatabase = process.env.DB_DATABASE;
  const originalJwtAccessSecret = process.env.JWT_ACCESS_SECRET;
  process.env.JWT_ACCESS_SECRET = jwtAccessSecret;
  const baseOptions = createDatabaseOptions(process.env);
  const administrationConnection = await createConnection({
    host: baseOptions.host,
    port: baseOptions.port,
    user: baseOptions.username,
    password: baseOptions.password,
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

    const httpServer = app.getHttpServer() as unknown as {
      address(): string | AddressInfo | null;
    };
    const address = asAddressInfo(httpServer.address());
    const endpoint = `http://127.0.0.1:${address.port}`;
    const password = 'M1.3 integration password 123!';
    const request = async <T>(
      path: string,
      body: Readonly<Record<string, unknown>>,
      correlationId: string,
    ): Promise<HttpResponse<T>> =>
      readJson(
        await fetch(`${endpoint}${path}`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-correlation-id': correlationId,
          },
          body: JSON.stringify(body),
        }),
      );
    const register = async (email: string, displayName: string): Promise<void> => {
      const response = await request<unknown>(
        '/auth/register',
        { email, password, displayName },
        `register-${email}`,
      );
      assert.equal(response.status, 201);
    };
    const login = (email: string, value = password, correlationId = 'login-success') =>
      request<AuthenticationResponse>('/auth/login', { email, password: value }, correlationId);
    const refresh = (refreshToken: string, correlationId: string) =>
      request<AuthenticationResponse>('/auth/refresh', { refreshToken }, correlationId);

    await register('user@example.com', 'SkyRoute User');
    const loginResponse = await login('  User@Example.COM  ');
    assert.equal(loginResponse.status, 200);
    assertAuthenticationResponse(loginResponse.body);
    assert.equal(loginResponse.body.user.email, 'user@example.com');
    assert.equal(loginResponse.body.user.status, 'ACTIVE');

    const accessPayload = verifyJwt(loginResponse.body.accessToken, jwtAccessSecret, {
      algorithms: ['HS256'],
    });
    assert.notEqual(typeof accessPayload, 'string');
    const typedAccessPayload = accessPayload as JwtPayload & { role: unknown; sid: unknown };
    assert.equal(typedAccessPayload.sub, loginResponse.body.user.id);
    assert.equal(typedAccessPayload.role, 'USER');
    assert.equal(typeof typedAccessPayload.sid, 'string');
    assert.equal(typeof typedAccessPayload.iat, 'number');
    assert.equal(typeof typedAccessPayload.exp, 'number');
    if (typeof typedAccessPayload.exp !== 'number' || typeof typedAccessPayload.iat !== 'number') {
      throw new Error('Access token did not include numeric iat and exp claims');
    }
    assert.equal(typedAccessPayload.exp - typedAccessPayload.iat, 900);

    const users = await app
      .get(DataSource)
      .query<ReadonlyArray<UserRow>>(
        'SELECT `password_hash`, `last_login_at` FROM `users` WHERE `email` = ?',
        ['user@example.com'],
      );
    const user = users.at(0);
    assert.ok(user);
    assert.notEqual(user.password_hash, password);
    assert.equal(await compare(password, user.password_hash), true);
    assert.notEqual(user.last_login_at, null);

    const originalTokenHash = hashRefreshToken(loginResponse.body.refreshToken);
    const originalSessions = await app
      .get(DataSource)
      .query<ReadonlyArray<SessionRow>>(
        'SELECT `id`, `user_id`, `token_hash`, `expires_at`, `revoked_at` FROM `refresh_token_sessions` WHERE `token_hash` = ?',
        [originalTokenHash],
      );
    const originalSession = originalSessions.at(0);
    assert.ok(originalSession);
    assert.equal(originalSession.token_hash, originalTokenHash);
    assert.equal(originalSession.token_hash.includes(loginResponse.body.refreshToken), false);
    assert.equal(originalSession.revoked_at, null);
    assert.ok(originalSession.expires_at.getTime() > Date.now() + 2_500_000_000);

    const wrongPassword = await request<ApiErrorResponse>(
      '/auth/login',
      { email: 'user@example.com', password: 'wrong password' },
      'login-wrong-password',
    );
    assert.equal(wrongPassword.status, 401);
    assertApiError(wrongPassword, 'INVALID_CREDENTIALS', 'login-wrong-password', '/auth/login');
    const unknownEmail = await request<ApiErrorResponse>(
      '/auth/login',
      { email: 'missing@example.com', password },
      'login-unknown-email',
    );
    assert.equal(unknownEmail.status, 401);
    assertApiError(unknownEmail, 'INVALID_CREDENTIALS', 'login-unknown-email', '/auth/login');

    const rotated = await refresh(loginResponse.body.refreshToken, 'refresh-success');
    assert.equal(rotated.status, 200);
    assertAuthenticationResponse(rotated.body);
    assert.notEqual(rotated.body.refreshToken, loginResponse.body.refreshToken);
    assert.notEqual(rotated.body.accessToken, loginResponse.body.accessToken);
    const rotatedTokenHash = hashRefreshToken(rotated.body.refreshToken);
    const rotationSessions = await app
      .get(DataSource)
      .query<ReadonlyArray<SessionRow>>(
        'SELECT `id`, `user_id`, `token_hash`, `expires_at`, `revoked_at` FROM `refresh_token_sessions` WHERE `user_id` = ?',
        [originalSession.user_id],
      );
    assert.equal(rotationSessions.filter((session) => session.revoked_at === null).length, 1);
    assert.equal(
      rotationSessions.find((session) => session.token_hash === originalTokenHash)?.revoked_at ===
        null,
      false,
    );
    assert.equal(
      rotationSessions.find((session) => session.token_hash === rotatedTokenHash)?.revoked_at,
      null,
    );

    const reusedToken = await request<ApiErrorResponse>(
      '/auth/refresh',
      { refreshToken: loginResponse.body.refreshToken },
      'refresh-reused',
    );
    assert.equal(reusedToken.status, 401);
    assertApiError(reusedToken, 'REFRESH_TOKEN_REVOKED', 'refresh-reused', '/auth/refresh');
    const malformedToken = await request<ApiErrorResponse>(
      '/auth/refresh',
      { refreshToken: 'malformed-refresh-token' },
      'refresh-malformed',
    );
    assert.equal(malformedToken.status, 401);
    assertApiError(malformedToken, 'INVALID_REFRESH_TOKEN', 'refresh-malformed', '/auth/refresh');

    await register('locked@example.com', 'Locked User');
    await app
      .get(DataSource)
      .query('UPDATE `users` SET `status` = ? WHERE `email` = ?', ['LOCKED', 'locked@example.com']);
    const lockedLogin = await request<ApiErrorResponse>(
      '/auth/login',
      { email: 'locked@example.com', password },
      'login-locked',
    );
    assert.equal(lockedLogin.status, 403);
    assertApiError(lockedLogin, 'ACCOUNT_LOCKED', 'login-locked', '/auth/login');

    await register('archived@example.com', 'Archived User');
    await app
      .get(DataSource)
      .query('UPDATE `users` SET `status` = ? WHERE `email` = ?', [
        'ARCHIVED',
        'archived@example.com',
      ]);
    const archivedLogin = await request<ApiErrorResponse>(
      '/auth/login',
      { email: 'archived@example.com', password },
      'login-archived',
    );
    assert.equal(archivedLogin.status, 403);
    assertApiError(archivedLogin, 'ACCOUNT_ARCHIVED', 'login-archived', '/auth/login');

    await register('expired@example.com', 'Expired User');
    const expiredLogin = await login('expired@example.com', password, 'login-expired');
    assert.equal(expiredLogin.status, 200);
    await app
      .get(DataSource)
      .query('UPDATE `refresh_token_sessions` SET `expires_at` = ? WHERE `token_hash` = ?', [
        new Date(Date.now() - 1_000),
        hashRefreshToken(expiredLogin.body.refreshToken),
      ]);
    const expiredRefresh = await request<ApiErrorResponse>(
      '/auth/refresh',
      { refreshToken: expiredLogin.body.refreshToken },
      'refresh-expired',
    );
    assert.equal(expiredRefresh.status, 401);
    assertApiError(expiredRefresh, 'REFRESH_TOKEN_EXPIRED', 'refresh-expired', '/auth/refresh');

    await register('status-change@example.com', 'Status Change User');
    const statusChangeLogin = await login(
      'status-change@example.com',
      password,
      'login-status-change',
    );
    assert.equal(statusChangeLogin.status, 200);
    await app
      .get(DataSource)
      .query('UPDATE `users` SET `status` = ? WHERE `email` = ?', [
        'LOCKED',
        'status-change@example.com',
      ]);
    const lockedRefresh = await request<ApiErrorResponse>(
      '/auth/refresh',
      { refreshToken: statusChangeLogin.body.refreshToken },
      'refresh-locked',
    );
    assert.equal(lockedRefresh.status, 403);
    assertApiError(lockedRefresh, 'ACCOUNT_LOCKED', 'refresh-locked', '/auth/refresh');

    await register('race@example.com', 'Race User');
    const raceLogin = await login('race@example.com', password, 'login-race');
    assert.equal(raceLogin.status, 200);
    const [firstRefresh, secondRefresh] = await Promise.all([
      refresh(raceLogin.body.refreshToken, 'refresh-race-one'),
      refresh(raceLogin.body.refreshToken, 'refresh-race-two'),
    ]);
    const raceResponses = [firstRefresh, secondRefresh].sort(
      (left, right) => left.status - right.status,
    );
    assert.equal(raceResponses[0]?.status, 200);
    assert.equal(raceResponses[1]?.status, 401);
    assertApiError(
      raceResponses[1] as unknown as HttpResponse<ApiErrorResponse>,
      'REFRESH_TOKEN_REVOKED',
      raceResponses[1]?.headers.get('x-correlation-id') ?? 'missing-correlation-id',
      '/auth/refresh',
    );
    const raceSessionRows = await app
      .get(DataSource)
      .query<ReadonlyArray<SessionRow>>(
        'SELECT `id`, `user_id`, `token_hash`, `expires_at`, `revoked_at` FROM `refresh_token_sessions` WHERE `user_id` = (SELECT `id` FROM `users` WHERE `email` = ?)',
        ['race@example.com'],
      );
    assert.equal(raceSessionRows.length, 2);
    assert.equal(raceSessionRows.filter((session) => session.revoked_at === null).length, 1);

    const health = await fetch(`${endpoint}/health`);
    assert.equal(health.status, 200);
    const logs = output.join('');
    assert.equal(logs.includes(password), false);
    assert.equal(logs.includes(loginResponse.body.accessToken), false);
    assert.equal(logs.includes(loginResponse.body.refreshToken), false);
    assert.equal(logs.includes(rotated.body.accessToken), false);
    assert.equal(logs.includes(rotated.body.refreshToken), false);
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
    process.stdout.write('M1.3 authentication verification passed.\n');
  })
  .catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    process.exitCode = 1;
  });
