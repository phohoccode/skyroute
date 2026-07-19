import { type MiddlewareConsumer, Module, type NestModule, RequestMethod } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { config as loadEnvironmentFiles } from 'dotenv';
import assert from 'node:assert/strict';
import 'reflect-metadata';
import { DataSource } from 'typeorm';

import { CorrelationIdMiddleware } from '../src/common/http/correlation-id.middleware';
import { ObservabilityModule } from '../src/common/observability.module';
import { StructuredLoggerService } from '../src/common/logging/structured-logger.service';
import { environmentFilePaths, parseApplicationEnvironment } from '../src/config/environment';
import { healthConfig } from '../src/config/health.config';
import { redisConfig } from '../src/config/redis.config';
import { createDatabaseOptions } from '../src/database/database.config';
import { DatabaseHealthIndicator } from '../src/modules/health/database-health.indicator';
import { HealthController } from '../src/modules/health/health.controller';
import { HealthService } from '../src/modules/health/health.service';
import type { HealthResponse } from '../src/modules/health/health.types';
import { RedisClientService } from '../src/modules/health/redis-client.service';
import { RedisHealthIndicator } from '../src/modules/health/redis-health.indicator';

type Scenario = Readonly<{
  databaseAvailable: boolean;
  expectedDatabaseStatus: 'down' | 'up';
  expectedHttpStatus: 200 | 503;
  expectedRedisStatus: 'down' | 'up';
  name: string;
  redisAvailable: boolean;
}>;

const closedLocalPort = 1;
const timeoutMs = 500;

loadEnvironmentFiles({ path: environmentFilePaths, override: false, quiet: true });
process.env.JWT_ACCESS_SECRET ??= 'm0.8-health-verification-jwt-secret-at-least-32-characters';

const environment = parseApplicationEnvironment(process.env);

function createDataSource(databaseAvailable: boolean): DataSource {
  const databaseEnvironment = databaseAvailable
    ? process.env
    : {
        ...process.env,
        DB_HOST: '127.0.0.1',
        DB_PORT: String(closedLocalPort),
        DB_USERNAME: 'health-verification-user',
        DB_PASSWORD: 'database-verification-secret',
        DB_DATABASE: 'health-verification-database',
      };

  return new DataSource({
    ...createDatabaseOptions(databaseEnvironment),
    connectTimeout: timeoutMs,
  });
}

async function initializeDataSource(dataSource: DataSource): Promise<void> {
  try {
    await dataSource.initialize();
  } catch {
    assert.equal(dataSource.isInitialized, false);
  }
}

async function runScenario(scenario: Scenario): Promise<void> {
  const dataSource = createDataSource(scenario.databaseAvailable);

  await initializeDataSource(dataSource);

  @Module({
    imports: [ObservabilityModule],
    controllers: [HealthController],
    providers: [
      HealthService,
      DatabaseHealthIndicator,
      RedisClientService,
      RedisHealthIndicator,
      { provide: DataSource, useValue: dataSource },
      { provide: healthConfig.KEY, useValue: { timeoutMs } },
      {
        provide: redisConfig.KEY,
        useValue: {
          host: scenario.redisAvailable ? environment.REDIS_HOST : '127.0.0.1',
          port: scenario.redisAvailable ? environment.REDIS_PORT : closedLocalPort,
        },
      },
    ],
  })
  class VerificationModule implements NestModule {
    public configure(consumer: MiddlewareConsumer): void {
      consumer
        .apply(CorrelationIdMiddleware)
        .forRoutes({ path: '{*path}', method: RequestMethod.ALL });
    }
  }

  const app = await NestFactory.create(VerificationModule, { bufferLogs: true });
  const logger = app.get(StructuredLoggerService);

  app.useLogger(logger);
  app.flushLogs();

  try {
    await app.listen(0, '127.0.0.1');

    const baseUrl = await app.getUrl();
    const correlationId = `health-${scenario.name}`;
    const startedAt = performance.now();
    const response = await fetch(`${baseUrl}/health`, {
      headers: { 'x-correlation-id': correlationId },
    });
    const durationMs = performance.now() - startedAt;
    const body = (await response.json()) as HealthResponse;
    const serializedBody = JSON.stringify(body);

    assert.equal(response.status, scenario.expectedHttpStatus);
    assert.equal(response.headers.get('x-correlation-id'), correlationId);
    assert.equal(body.status, scenario.expectedHttpStatus === 200 ? 'ok' : 'error');
    assert.equal(body.checks.api.status, 'up');
    assert.equal(body.checks.database.status, scenario.expectedDatabaseStatus);
    assert.equal(body.checks.redis.status, scenario.expectedRedisStatus);
    assert.equal(Number.isNaN(Date.parse(body.timestamp)), false);
    assert.equal(durationMs < timeoutMs * 3, true);
    assert.equal(serializedBody.includes('database-verification-secret'), false);
    assert.equal(serializedBody.includes('health-verification-user'), false);
    assert.equal(serializedBody.includes('127.0.0.1'), false);

    if (scenario.name === 'healthy') {
      const generatedIdResponse = await fetch(`${baseUrl}/health`);

      assert.equal(generatedIdResponse.status, 200);
      assert.match(generatedIdResponse.headers.get('x-correlation-id') ?? '', /^[0-9a-f-]{36}$/i);
      await generatedIdResponse.body?.cancel();
    }
  } finally {
    await app.close();

    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

async function verify(): Promise<void> {
  const scenarios: readonly Scenario[] = [
    {
      databaseAvailable: true,
      expectedDatabaseStatus: 'up',
      expectedHttpStatus: 200,
      expectedRedisStatus: 'up',
      name: 'healthy',
      redisAvailable: true,
    },
    {
      databaseAvailable: false,
      expectedDatabaseStatus: 'down',
      expectedHttpStatus: 503,
      expectedRedisStatus: 'up',
      name: 'database-down',
      redisAvailable: true,
    },
    {
      databaseAvailable: true,
      expectedDatabaseStatus: 'up',
      expectedHttpStatus: 503,
      expectedRedisStatus: 'down',
      name: 'redis-down',
      redisAvailable: false,
    },
    {
      databaseAvailable: false,
      expectedDatabaseStatus: 'down',
      expectedHttpStatus: 503,
      expectedRedisStatus: 'down',
      name: 'dependencies-down',
      redisAvailable: false,
    },
  ];

  for (const scenario of scenarios) {
    await runScenario(scenario);
  }

  process.stdout.write(
    `${JSON.stringify({ message: 'M0.8 runtime verification passed', success: true })}\n`,
  );
}

void verify().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
