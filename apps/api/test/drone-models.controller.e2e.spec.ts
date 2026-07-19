import 'reflect-metadata';

import { Module, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { NestFactory } from '@nestjs/core';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { AddressInfo } from 'node:net';
import type { Repository } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { AccessTokenAuthGuard } from '@api/common/auth/access-token-auth.guard';
import { RolesGuard } from '@api/common/auth/roles.guard';
import { CorrelationIdMiddleware } from '@api/common/http/correlation-id.middleware';
import { ObservabilityModule } from '@api/common/observability.module';
import { DroneModelsController } from '@api/modules/drone-catalog/drone-models.controller';
import { DroneModelsService } from '@api/modules/drone-catalog/drone-models.service';
import { DroneModel } from '@api/modules/drone-catalog/entities/drone-model.entity';
import { DroneModelStatus } from '@api/modules/drone-catalog/entities/drone-model.enums';
import { InvalidAccessTokenException } from '@api/modules/auth/auth.exceptions';
import { RefreshSessionService } from '@api/modules/auth/services/refresh-session.service';
import { TokenService } from '@api/modules/auth/services/token.service';
import { User } from '@api/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '@api/modules/users/entities/user.enums';

const tokenConfig = {
  accessSecret: 'drone-models-e2e-test-secret-at-least-32-characters',
  accessTtlSeconds: 900,
  refreshTtlSeconds: 2_592_000,
};

function createModel(
  id: string,
  modelName: string,
  status: DroneModelStatus,
  archivedAt: Date | null,
  version = 1,
): DroneModel {
  return Object.assign(new DroneModel(), {
    id,
    manufacturer: 'SkyRoute Demo',
    modelName,
    weightKg: '1.000',
    cruiseSpeedMps: '10.000',
    maxSpeedMps: '15.000',
    maxWindSpeedMps: '10.000',
    nominalFlightMinutes: '25.00',
    version,
    status,
    archivedAt,
    createdAt: new Date('2026-07-19T00:00:00.000Z'),
    updatedAt: new Date('2026-07-19T00:00:00.000Z'),
    userDrones: [],
  });
}

function createRepository(models: readonly DroneModel[]): Repository<DroneModel> {
  const queryBuilder = {
    addOrderBy: () => queryBuilder,
    andWhere: () => queryBuilder,
    getMany: () =>
      Promise.resolve(
        models
          .filter((model) => model.status === DroneModelStatus.ACTIVE && model.archivedAt === null)
          .toSorted((left, right) => {
            return (
              left.manufacturer.localeCompare(right.manufacturer) ||
              left.modelName.localeCompare(right.modelName) ||
              left.version - right.version ||
              left.id.localeCompare(right.id)
            );
          }),
      ),
    orderBy: () => queryBuilder,
    where: () => queryBuilder,
  };

  return {
    createQueryBuilder: vi.fn(() => queryBuilder),
  } as unknown as Repository<DroneModel>;
}

type ErrorEnvelope = Readonly<{
  error: Readonly<{
    code: string;
    correlationId: string;
  }>;
  path: string;
  success: false;
}>;

describe('GET /drone-models (E2E)', () => {
  let app: INestApplication;
  let baseUrl = '';
  let accessToken = '';

  beforeAll(async () => {
    const user = Object.assign(new User(), {
      id: '1',
      email: 'pilot@example.com',
      displayName: 'SkyRoute Pilot',
      role: UserRole.USER,
      status: UserStatus.ACTIVE,
    });
    const tokens = new TokenService(tokenConfig);
    const refreshSessions = {
      getAccessSession: vi.fn<RefreshSessionService['getAccessSession']>((claims) => {
        if (claims.sessionId !== 'session-1' || claims.userId !== user.id) {
          throw new InvalidAccessTokenException();
        }

        return Promise.resolve({ session: { id: 'session-1' }, user } as Awaited<
          ReturnType<RefreshSessionService['getAccessSession']>
        >);
      }),
    };
    const repository = createRepository([
      createModel('3', 'Trainer', DroneModelStatus.INACTIVE, null),
      createModel('2', 'Surveyor', DroneModelStatus.ACTIVE, null),
      createModel('4', 'Scout', DroneModelStatus.ARCHIVED, new Date('2026-07-18T00:00:00.000Z')),
      createModel('1', 'Scout', DroneModelStatus.ACTIVE, null, 2),
    ]);

    @Module({
      imports: [ObservabilityModule],
      controllers: [DroneModelsController],
      providers: [
        DroneModelsService,
        AccessTokenAuthGuard,
        RolesGuard,
        { provide: TokenService, useValue: tokens },
        { provide: RefreshSessionService, useValue: refreshSessions },
        { provide: getRepositoryToken(DroneModel), useValue: repository },
        { provide: APP_GUARD, useExisting: AccessTokenAuthGuard },
        { provide: APP_GUARD, useExisting: RolesGuard },
      ],
    })
    class DroneModelsFixtureModule {}

    app = await NestFactory.create(DroneModelsFixtureModule, { logger: false });
    const correlationMiddleware = app.get(CorrelationIdMiddleware);
    app.use(correlationMiddleware.use.bind(correlationMiddleware));
    await app.listen(0, '127.0.0.1');
    const server = app.getHttpServer() as unknown as Readonly<{
      address(): AddressInfo | null | string;
    }>;
    const address = server.address();

    if (address === null || typeof address === 'string') {
      throw new Error('Expected the drone model fixture to listen on a TCP port');
    }

    baseUrl = `http://127.0.0.1:${address.port}`;
    accessToken = tokens.issueAccessToken(user, 'session-1').accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires authentication and preserves the standard error envelope and correlation ID', async () => {
    const response = await fetch(`${baseUrl}/drone-models`, {
      headers: { 'x-correlation-id': 'm23-auth-required' },
    });
    const body = (await response.json()) as ErrorEnvelope;

    expect(response.status).toBe(401);
    expect(response.headers.get('x-correlation-id')).toBe('m23-auth-required');
    expect(body).toMatchObject({
      success: false,
      error: { code: 'INVALID_ACCESS_TOKEN', correlationId: 'm23-auth-required' },
      path: '/drone-models',
    });
  });

  it('returns only active non-archived models in a stable, safe response order', async () => {
    const response = await fetch(`${baseUrl}/drone-models`, {
      headers: {
        authorization: `Bearer ${accessToken}`,
        'x-correlation-id': 'm23-active-list',
      },
    });
    const body = (await response.json()) as readonly Record<string, unknown>[];

    expect(response.status).toBe(200);
    expect(response.headers.get('x-correlation-id')).toBe('m23-active-list');
    expect(body.map((model) => model.modelName)).toEqual(['Scout', 'Surveyor']);
    expect(body).toEqual([
      expect.objectContaining({ id: '1', modelName: 'Scout', version: 2 }),
      expect.objectContaining({ id: '2', modelName: 'Surveyor', version: 1 }),
    ]);
    expect(body.every((model) => !('status' in model) && !('archivedAt' in model))).toBe(true);
    expect(body.every((model) => !('createdAt' in model) && !('updatedAt' in model))).toBe(true);
  });
});
