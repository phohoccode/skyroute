import 'reflect-metadata';

import { Controller, Get, Module, UseGuards, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { sign } from 'jsonwebtoken';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { AccessTokenAuthGuard } from '@api/common/auth/access-token-auth.guard';
import { RolesGuard } from '@api/common/auth/roles.guard';
import { Roles } from '@api/common/auth/roles.decorator';
import { CorrelationIdMiddleware } from '@api/common/http/correlation-id.middleware';
import { ObservabilityModule } from '@api/common/observability.module';
import { InvalidAccessTokenException } from '@api/modules/auth/auth.exceptions';
import { RefreshSessionService } from '@api/modules/auth/services/refresh-session.service';
import { TokenService } from '@api/modules/auth/services/token.service';
import { User } from '@api/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '@api/modules/users/entities/user.enums';

const accessSecret = 'admin-authorization-test-secret-at-least-32-characters';
const tokenConfig = {
  accessSecret,
  accessTtlSeconds: 900,
  refreshTtlSeconds: 2_592_000,
};

function createUser(id: string, role: UserRole): User {
  return Object.assign(new User(), {
    id,
    email: `${role.toLowerCase()}@example.com`,
    displayName: `SkyRoute ${role}`,
    role,
    status: UserStatus.ACTIVE,
  });
}

type ErrorEnvelope = Readonly<{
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

@Controller('_test/admin-authorization')
@UseGuards(AccessTokenAuthGuard, RolesGuard)
class AdminAuthorizationFixtureController {
  @Get()
  @Roles(UserRole.ADMIN)
  public getAdminFixture(this: void): Readonly<{ authorization: 'passed' }> {
    return { authorization: 'passed' };
  }
}

describe('admin authorization fixture (E2E)', () => {
  let app: INestApplication;
  let baseUrl = '';
  let adminAccessToken = '';
  let userAccessToken = '';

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

    @Module({
      imports: [ObservabilityModule],
      controllers: [AdminAuthorizationFixtureController],
      providers: [
        AccessTokenAuthGuard,
        RolesGuard,
        { provide: TokenService, useValue: tokens },
        { provide: RefreshSessionService, useValue: refreshSessions },
      ],
    })
    class AdminAuthorizationFixtureModule {}

    app = await NestFactory.create(AdminAuthorizationFixtureModule, { logger: false });
    const correlationMiddleware = app.get(CorrelationIdMiddleware);
    app.use(correlationMiddleware.use.bind(correlationMiddleware));
    await app.listen(0, '127.0.0.1');
    const server = app.getHttpServer() as unknown as Readonly<{
      address(): AddressInfo | null | string;
    }>;
    const address = server.address();

    if (address === null || typeof address === 'string') {
      throw new Error('Expected the authorization fixture to listen on a TCP port');
    }

    baseUrl = `http://127.0.0.1:${address.port}`;
    userAccessToken = tokens.issueAccessToken(user, 'user-session').accessToken;
    adminAccessToken = tokens.issueAccessToken(admin, 'admin-session').accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  async function requestAdminFixture(
    correlationId: string,
    accessToken?: string,
  ): Promise<Response> {
    return fetch(`${baseUrl}/_test/admin-authorization`, {
      headers: {
        'x-correlation-id': correlationId,
        ...(accessToken === undefined ? {} : { authorization: `Bearer ${accessToken}` }),
      },
    });
  }

  it('rejects a request without a token using the standard safe error envelope', async () => {
    const response = await requestAdminFixture('m112-missing-token');
    const body = (await response.json()) as ErrorEnvelope;

    expect(response.status).toBe(401);
    expect(response.headers.get('x-correlation-id')).toBe('m112-missing-token');
    expect(body).toMatchObject({
      success: false,
      error: {
        code: 'INVALID_ACCESS_TOKEN',
        correlationId: 'm112-missing-token',
        details: [],
      },
      path: '/_test/admin-authorization',
    });
    expect(JSON.stringify(body)).not.toContain('stack');
    expect(JSON.stringify(body)).not.toContain('Bearer');
  });

  it('rejects an authenticated User with 403 before the Admin fixture handler runs', async () => {
    const response = await requestAdminFixture('m112-user-forbidden', userAccessToken);
    const body = (await response.json()) as ErrorEnvelope;

    expect(response.status).toBe(403);
    expect(response.headers.get('x-correlation-id')).toBe('m112-user-forbidden');
    expect(body.error.code).toBe('INSUFFICIENT_ROLE');
    expect(body.error.correlationId).toBe('m112-user-forbidden');
    expect(JSON.stringify(body)).not.toContain(userAccessToken);
  });

  it('allows an Admin through the real access-token and role guard composition', async () => {
    const response = await requestAdminFixture('m112-admin-authorized', adminAccessToken);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ authorization: 'passed' });
  });

  it('does not elevate a User when a client forges an ADMIN role claim', async () => {
    const forgedToken = sign({ role: UserRole.ADMIN, sid: 'user-session' }, accessSecret, {
      algorithm: 'HS256',
      expiresIn: 900,
      subject: '1',
    });
    const response = await requestAdminFixture('m112-forged-role', forgedToken);
    const body = (await response.json()) as ErrorEnvelope;

    expect(response.status).toBe(401);
    expect(body.error.code).toBe('INVALID_ACCESS_TOKEN');
    expect(JSON.stringify(body)).not.toContain(forgedToken);
  });
});
