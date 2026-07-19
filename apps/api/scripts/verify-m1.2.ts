import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';

import { NestFactory } from '@nestjs/core';
import { config as loadEnvironmentFile } from 'dotenv';
import { compare } from 'bcryptjs';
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

type RegisterResponse = Readonly<{
  createdAt: string;
  displayName: string;
  email: string;
  id: string;
  role: string;
  status: string;
}>;

type HttpResponse<T> = Readonly<{
  body: T;
  headers: Headers;
  status: number;
}>;

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

function asAddressInfo(address: string | AddressInfo | null): AddressInfo {
  if (address === null || typeof address === 'string') {
    throw new Error('Nest test app did not provide a TCP address');
  }

  return address;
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
): void {
  assert.equal(response.body.success, false);
  assert.equal(response.body.error.code, code);
  assert.equal(response.body.error.correlationId, correlationId);
  assert.equal(response.headers.get('x-correlation-id'), correlationId);
  assert.equal(response.body.path, '/auth/register');
}

async function verify(): Promise<void> {
  const temporaryDatabase = `skyroute_m12_${process.pid}_${Date.now()}`;
  assert.match(temporaryDatabase, /^skyroute_m12_\d+_\d+$/);

  const originalDatabase = process.env.DB_DATABASE;
  const originalJwtAccessSecret = process.env.JWT_ACCESS_SECRET;
  process.env.JWT_ACCESS_SECRET ??= 'm1.2-integration-jwt-access-secret-at-least-32-characters';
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
    const endpoint = `http://127.0.0.1:${address.port}/auth/register`;
    const password = 'M1.2 integration password 123!';
    const register = async (
      body: Readonly<Record<string, unknown>>,
      correlationId: string,
    ): Promise<HttpResponse<unknown>> =>
      readJson(
        await fetch(endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-correlation-id': correlationId,
          },
          body: JSON.stringify(body),
        }),
      );

    const registered = (await register(
      {
        email: '  User@Example.COM  ',
        password,
        displayName: '  SkyRoute User  ',
      },
      'register-success',
    )) as HttpResponse<RegisterResponse>;
    assert.equal(registered.status, 201);
    assert.equal(registered.body.email, 'user@example.com');
    assert.equal(registered.body.displayName, 'SkyRoute User');
    assert.equal(registered.body.role, 'USER');
    assert.equal(registered.body.status, 'ACTIVE');
    assert.equal(typeof registered.body.id, 'string');
    assert.equal(typeof registered.body.createdAt, 'string');
    assert.equal('passwordHash' in registered.body, false);
    assert.equal('accessToken' in registered.body, false);
    assert.equal('refreshToken' in registered.body, false);

    const users = await app
      .get(DataSource)
      .query<
        ReadonlyArray<
          Readonly<{ email: string; password_hash: string; role: string; status: string }>
        >
      >(
        'SELECT \`email\`, \`password_hash\`, \`role\`, \`status\` FROM \`users\` WHERE \`email\` = ?',
        ['user@example.com'],
      );
    const user = users.at(0);
    assert.ok(user);
    assert.equal(user.email, 'user@example.com');
    assert.notEqual(user.password_hash, password);
    assert.equal(await compare(password, user.password_hash), true);
    assert.equal(user.role, 'USER');
    assert.equal(user.status, 'ACTIVE');

    const exactDuplicate = (await register(
      {
        email: 'user@example.com',
        password,
        displayName: 'Duplicate User',
      },
      'register-duplicate',
    )) as HttpResponse<ApiErrorResponse>;
    assert.equal(exactDuplicate.status, 409);
    assertApiError(exactDuplicate, 'EMAIL_ALREADY_EXISTS', 'register-duplicate');

    const caseDuplicate = (await register(
      {
        email: 'USER@EXAMPLE.COM',
        password,
        displayName: 'Case Duplicate',
      },
      'register-case-duplicate',
    )) as HttpResponse<ApiErrorResponse>;
    assert.equal(caseDuplicate.status, 409);
    assertApiError(caseDuplicate, 'EMAIL_ALREADY_EXISTS', 'register-case-duplicate');

    const invalidRequest = (await register(
      {
        email: 'invalid-email',
        password,
        displayName: 'SkyRoute User',
        role: 'ADMIN',
      },
      'register-validation-error',
    )) as HttpResponse<ApiErrorResponse>;
    assert.equal(invalidRequest.status, 400);
    assertApiError(invalidRequest, 'VALIDATION_ERROR', 'register-validation-error');
    assert.equal(JSON.stringify(invalidRequest.body).includes(password), false);

    const [firstRaceResponse, secondRaceResponse] = await Promise.all([
      register(
        {
          email: 'race@example.com',
          password,
          displayName: 'Race One',
        },
        'register-race-one',
      ),
      register(
        {
          email: 'RACE@EXAMPLE.COM',
          password,
          displayName: 'Race Two',
        },
        'register-race-two',
      ),
    ]);
    const raceResponses = [firstRaceResponse, secondRaceResponse].sort(
      (left, right) => left.status - right.status,
    );
    assert.equal(raceResponses[0]?.status, 201);
    assert.equal(raceResponses[1]?.status, 409);
    assertApiError(
      raceResponses[1] as HttpResponse<ApiErrorResponse>,
      'EMAIL_ALREADY_EXISTS',
      raceResponses[1]?.headers.get('x-correlation-id') ?? 'missing-correlation-id',
    );

    const emailCount = await app
      .get(DataSource)
      .query<ReadonlyArray<Readonly<{ count: string }>>>(
        'SELECT COUNT(*) AS \`count\` FROM \`users\` WHERE \`email\` = ?',
        ['user@example.com'],
      );
    assert.equal(emailCount.at(0)?.count, '1');
    const sessionCount = await app
      .get(DataSource)
      .query<ReadonlyArray<Readonly<{ count: string }>>>(
        'SELECT COUNT(*) AS \`count\` FROM \`refresh_token_sessions\`',
      );
    assert.equal(sessionCount.at(0)?.count, '0');

    const logs = output.join('');
    assert.equal(logs.includes(password), false);
    assert.equal(logs.includes(user.password_hash), false);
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

verify()
  .then(() => {
    process.stdout.write('M1.2 registration verification passed.\n');
  })
  .catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    process.exitCode = 1;
  });
