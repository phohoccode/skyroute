import 'reflect-metadata';

import { Module, type INestApplication } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { AccessTokenAuthGuard } from '@api/common/auth/access-token-auth.guard';
import { RolesGuard } from '@api/common/auth/roles.guard';
import { CorrelationIdMiddleware } from '@api/common/http/correlation-id.middleware';
import { ObservabilityModule } from '@api/common/observability.module';
import { AdminManagementController } from '@api/modules/admin/admin-management.controller';
import { AdminManagementService } from '@api/modules/admin/admin-management.service';
import { InvalidAccessTokenException } from '@api/modules/auth/auth.exceptions';
import { RefreshSessionService } from '@api/modules/auth/services/refresh-session.service';
import { TokenService } from '@api/modules/auth/services/token.service';
import { User } from '@api/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '@api/modules/users/entities/user.enums';

const tokenConfig = {
  accessSecret: 'admin-drone-model-bulk-test-secret-at-least-32-characters',
  accessTtlSeconds: 900,
  refreshTtlSeconds: 2_592_000,
};

const items = [
  {
    manufacturer: 'SkyRoute Test',
    modelName: 'Bulk One',
    version: 1,
    weightKg: 0.249,
    cruiseSpeedMps: 6,
    maxSpeedMps: 16,
    maxWindSpeedMps: 10.7,
    nominalFlightMinutes: 34,
  },
];

function createUser(id: string, role: UserRole): User {
  return Object.assign(new User(), {
    id,
    email: `${role.toLowerCase()}-bulk@example.test`,
    displayName: `Bulk ${role}`,
    role,
    status: UserStatus.ACTIVE,
  });
}

describe('POST /admin/drone-models/bulk-drafts (E2E)', () => {
  let app: INestApplication;
  let baseUrl = '';
  let adminAccessToken = '';
  let userAccessToken = '';
  const createDroneModelsBulk = vi.fn<AdminManagementService['createDroneModelsBulk']>();

  beforeAll(async () => {
    const tokens = new TokenService(tokenConfig);
    const user = createUser('1', UserRole.USER);
    const admin = createUser('2', UserRole.ADMIN);
    const sessions = new Map([
      ['user-session', { session: { id: 'user-session' }, user }],
      ['admin-session', { session: { id: 'admin-session' }, user: admin }],
    ]);
    const refreshSessions = {
      getAccessSession: vi.fn<RefreshSessionService['getAccessSession']>((claims) => {
        const activeSession = sessions.get(claims.sessionId);
        if (activeSession === undefined || activeSession.user.id !== claims.userId) {
          throw new InvalidAccessTokenException();
        }
        return Promise.resolve(
          activeSession as Awaited<ReturnType<RefreshSessionService['getAccessSession']>>,
        );
      }),
    };
    createDroneModelsBulk.mockResolvedValue({
      createdCount: 1,
      items: [{ id: '101', ...items[0], status: 'DRAFT' }],
    });

    @Module({
      imports: [ObservabilityModule],
      controllers: [AdminManagementController],
      providers: [
        AccessTokenAuthGuard,
        RolesGuard,
        { provide: APP_GUARD, useExisting: AccessTokenAuthGuard },
        { provide: APP_GUARD, useExisting: RolesGuard },
        { provide: TokenService, useValue: tokens },
        { provide: RefreshSessionService, useValue: refreshSessions },
        { provide: AdminManagementService, useValue: { createDroneModelsBulk } },
      ],
    })
    class AdminDroneModelBulkFixtureModule {}

    app = await NestFactory.create(AdminDroneModelBulkFixtureModule, { logger: false });
    const correlationMiddleware = app.get(CorrelationIdMiddleware);
    app.use(correlationMiddleware.use.bind(correlationMiddleware));
    await app.listen(0, '127.0.0.1');
    const address = (app.getHttpServer() as { address(): AddressInfo | null | string }).address();
    if (address === null || typeof address === 'string') throw new Error('Expected a TCP port');
    baseUrl = `http://127.0.0.1:${address.port}`;
    userAccessToken = tokens.issueAccessToken(user, 'user-session').accessToken;
    adminAccessToken = tokens.issueAccessToken(admin, 'admin-session').accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  function requestBulk(correlationId: string, accessToken?: string): Promise<Response> {
    return fetch(`${baseUrl}/admin/drone-models/bulk-drafts`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-correlation-id': correlationId,
        ...(accessToken === undefined ? {} : { authorization: `Bearer ${accessToken}` }),
      },
      body: JSON.stringify({ items }),
    });
  }

  it('rejects an anonymous request before invoking the bulk service', async () => {
    const response = await requestBulk('bulk-anonymous');
    const body = (await response.json()) as { error: { code: string; correlationId: string } };

    expect(response.status).toBe(401);
    expect(body.error).toMatchObject({
      code: 'INVALID_ACCESS_TOKEN',
      correlationId: 'bulk-anonymous',
    });
    expect(createDroneModelsBulk).not.toHaveBeenCalled();
  });

  it('rejects a User before invoking the bulk service', async () => {
    const response = await requestBulk('bulk-user', userAccessToken);
    const body = (await response.json()) as { error: { code: string; correlationId: string } };

    expect(response.status).toBe(403);
    expect(body.error).toMatchObject({ code: 'INSUFFICIENT_ROLE', correlationId: 'bulk-user' });
    expect(createDroneModelsBulk).not.toHaveBeenCalled();
  });

  it('allows an Admin and passes the validated wrapper to the bulk service', async () => {
    const response = await requestBulk('bulk-admin', adminAccessToken);

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({ createdCount: 1 });
    expect(createDroneModelsBulk).toHaveBeenCalledOnce();
    expect(createDroneModelsBulk).toHaveBeenCalledWith(
      expect.objectContaining({ role: UserRole.ADMIN, userId: '2' }),
      { items },
    );
  });
});
