import 'reflect-metadata';

import { Module, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { NestFactory } from '@nestjs/core';
import type { AddressInfo } from 'node:net';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { AccessTokenAuthGuard } from '@api/common/auth/access-token-auth.guard';
import { RolesGuard } from '@api/common/auth/roles.guard';
import { CorrelationIdMiddleware } from '@api/common/http/correlation-id.middleware';
import { ObservabilityModule } from '@api/common/observability.module';
import { InvalidAccessTokenException } from '@api/modules/auth/auth.exceptions';
import { RefreshSessionService } from '@api/modules/auth/services/refresh-session.service';
import { TokenService } from '@api/modules/auth/services/token.service';
import { UserDronesController } from '@api/modules/user-drones/user-drones.controller';
import { UserDronesService } from '@api/modules/user-drones/user-drones.service';
import { User } from '@api/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '@api/modules/users/entities/user.enums';

import {
  createActiveDroneModel,
  createUserDroneDataSource,
  type UserDroneStore,
} from './support/user-drone-data-source';

const tokenConfig = {
  accessSecret: 'user-drones-e2e-test-secret-at-least-32-characters',
  accessTtlSeconds: 900,
  refreshTtlSeconds: 2_592_000,
};

type ErrorEnvelope = Readonly<{
  error: Readonly<{
    code: string;
    correlationId: string;
  }>;
  path: string;
  success: false;
}>;

describe('User Drone API (E2E)', () => {
  let app: INestApplication;
  let baseUrl = '';
  let ownerToken = '';
  let otherUserToken = '';
  let store: UserDroneStore;

  beforeAll(async () => {
    const owner = Object.assign(new User(), {
      id: '1',
      email: 'owner@example.com',
      displayName: 'Owner',
      role: UserRole.USER,
      status: UserStatus.ACTIVE,
    });
    const otherUser = Object.assign(new User(), {
      id: '2',
      email: 'other@example.com',
      displayName: 'Other user',
      role: UserRole.USER,
      status: UserStatus.ACTIVE,
    });
    const tokens = new TokenService(tokenConfig);
    const refreshSessions = {
      getAccessSession: vi.fn<RefreshSessionService['getAccessSession']>((claims) => {
        const user =
          claims.userId === owner.id ? owner : claims.userId === otherUser.id ? otherUser : null;

        if (user === null || !['owner-session', 'other-session'].includes(claims.sessionId)) {
          throw new InvalidAccessTokenException();
        }

        return Promise.resolve({ session: { id: claims.sessionId }, user } as Awaited<
          ReturnType<RefreshSessionService['getAccessSession']>
        >);
      }),
    };
    const fixture = createUserDroneDataSource({ models: [createActiveDroneModel('10')] });
    store = fixture.store;

    @Module({
      imports: [ObservabilityModule],
      controllers: [UserDronesController],
      providers: [
        UserDronesService,
        AccessTokenAuthGuard,
        RolesGuard,
        { provide: DataSource, useValue: fixture.dataSource },
        { provide: TokenService, useValue: tokens },
        { provide: RefreshSessionService, useValue: refreshSessions },
        { provide: APP_GUARD, useExisting: AccessTokenAuthGuard },
        { provide: APP_GUARD, useExisting: RolesGuard },
      ],
    })
    class UserDronesFixtureModule {}

    app = await NestFactory.create(UserDronesFixtureModule, { logger: false });
    const correlationMiddleware = app.get(CorrelationIdMiddleware);
    app.use(correlationMiddleware.use.bind(correlationMiddleware));
    await app.listen(0, '127.0.0.1');
    const server = app.getHttpServer() as unknown as Readonly<{
      address(): AddressInfo | null | string;
    }>;
    const address = server.address();

    if (address === null || typeof address === 'string') {
      throw new Error('Expected the user drone fixture to listen on a TCP port');
    }

    baseUrl = `http://127.0.0.1:${address.port}`;
    ownerToken = tokens.issueAccessToken(owner, 'owner-session').accessToken;
    otherUserToken = tokens.issueAccessToken(otherUser, 'other-session').accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires authentication with the standard error envelope', async () => {
    const response = await fetch(`${baseUrl}/drones`, {
      headers: { 'x-correlation-id': 'm24-auth-required' },
    });
    const body = (await response.json()) as ErrorEnvelope;

    expect(response.status).toBe(401);
    expect(body).toMatchObject({
      success: false,
      error: { code: 'INVALID_ACCESS_TOKEN', correlationId: 'm24-auth-required' },
      path: '/drones',
    });
  });

  it('creates standard and custom configurations without accepting a client owner ID', async () => {
    const invalidResponse = await fetch(`${baseUrl}/drones`, {
      method: 'POST',
      headers: { authorization: `Bearer ${ownerToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ displayName: 'Spoofed', droneModelId: '10', ownerId: '2' }),
    });
    const standardResponse = await fetch(`${baseUrl}/drones`, {
      method: 'POST',
      headers: { authorization: `Bearer ${ownerToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ displayName: 'Survey drone', droneModelId: '10' }),
    });
    const customResponse = await fetch(`${baseUrl}/drones`, {
      method: 'POST',
      headers: { authorization: `Bearer ${otherUserToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Custom drone',
        customSpecs: {
          weightKg: 1.2,
          cruiseSpeedMps: 12,
          maxSpeedMps: 18,
          maxWindSpeedMps: 10,
          nominalFlightMinutes: 28,
        },
      }),
    });
    const standard = (await standardResponse.json()) as Readonly<{
      id: string;
      configuration: { type: string };
      flightPlanSpecification: { available: boolean; maximumSpeedMps: number; source: string };
    }>;
    const custom = (await customResponse.json()) as Readonly<{
      configuration: { label: string; type: string };
      flightPlanSpecification: { available: boolean; maximumSpeedMps: number; source: string };
    }>;

    expect(invalidResponse.status).toBe(400);
    expect(standardResponse.status).toBe(201);
    expect(customResponse.status).toBe(201);
    expect(standard.configuration.type).toBe('STANDARD');
    expect(standard.flightPlanSpecification).toEqual({
      available: true,
      maximumSpeedMps: 15,
      source: 'STANDARD_MODEL',
    });
    expect(custom.configuration).toMatchObject({
      type: 'CUSTOM',
      label: 'User-provided configuration',
    });
    expect(custom.flightPlanSpecification).toEqual({
      available: true,
      maximumSpeedMps: 18,
      source: 'USER_PROVIDED_CONFIGURATION',
    });
    expect(store.drones).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: standard.id, ownerId: '1' }),
        expect.objectContaining({ ownerId: '2', isCustomConfiguration: true }),
      ]),
    );
  });

  it('blocks cross-user detail, update, and archive attempts and archives only the owner record', async () => {
    const ownerDrone = store.drones.find((drone) => drone.ownerId === '1');

    if (ownerDrone === undefined) {
      throw new Error('Expected the prior test to create an owner drone');
    }

    const headers = { authorization: `Bearer ${otherUserToken}` };
    const [detailResponse, updateResponse, archiveResponse] = await Promise.all([
      fetch(`${baseUrl}/drones/${ownerDrone.id}`, { headers }),
      fetch(`${baseUrl}/drones/${ownerDrone.id}`, {
        method: 'PATCH',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({ displayName: 'Taken over' }),
      }),
      fetch(`${baseUrl}/drones/${ownerDrone.id}`, { method: 'DELETE', headers }),
    ]);
    const detailBody = (await detailResponse.json()) as ErrorEnvelope;

    expect(detailResponse.status).toBe(404);
    expect(updateResponse.status).toBe(404);
    expect(archiveResponse.status).toBe(404);
    expect(detailBody.error.code).toBe('NOT_FOUND');
    expect(ownerDrone.status).toBe('ACTIVE');

    const ownerArchiveResponse = await fetch(`${baseUrl}/drones/${ownerDrone.id}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    const ownerListResponse = await fetch(`${baseUrl}/drones`, {
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    const ownerList = (await ownerListResponse.json()) as readonly unknown[];

    expect(ownerArchiveResponse.status).toBe(200);
    expect(ownerDrone.archivedAt).toBeInstanceOf(Date);
    expect(ownerList).toEqual([]);
  });
});
