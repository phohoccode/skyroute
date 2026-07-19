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
import { BatteriesController } from '@api/modules/user-drones/batteries.controller';
import { BatteriesService } from '@api/modules/user-drones/batteries.service';
import { User } from '@api/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '@api/modules/users/entities/user.enums';

import {
  createActiveDroneModel,
  createActiveStandardUserDrone,
  createUserDroneDataSource,
  type UserDroneStore,
} from './support/user-drone-data-source';

const tokenConfig = {
  accessSecret: 'batteries-e2e-test-secret-at-least-32-characters',
  accessTtlSeconds: 900,
  refreshTtlSeconds: 2_592_000,
};

type ErrorEnvelope = Readonly<{
  error: Readonly<{ code: string; correlationId: string }>;
  path: string;
  success: false;
}>;

describe('Battery API (E2E)', () => {
  let app: INestApplication;
  let baseUrl = '';
  let ownerToken = '';
  let otherUserToken = '';
  let store: UserDroneStore;
  let ownerBatteryId = '';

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
    const fixture = createUserDroneDataSource({
      models: [createActiveDroneModel('10')],
      drones: [
        createActiveStandardUserDrone('1', owner.id, '10'),
        createActiveStandardUserDrone('2', otherUser.id, '10'),
      ],
    });
    store = fixture.store;

    @Module({
      imports: [ObservabilityModule],
      controllers: [BatteriesController],
      providers: [
        BatteriesService,
        AccessTokenAuthGuard,
        RolesGuard,
        { provide: DataSource, useValue: fixture.dataSource },
        { provide: TokenService, useValue: tokens },
        { provide: RefreshSessionService, useValue: refreshSessions },
        { provide: APP_GUARD, useExisting: AccessTokenAuthGuard },
        { provide: APP_GUARD, useExisting: RolesGuard },
      ],
    })
    class BatteriesFixtureModule {}

    app = await NestFactory.create(BatteriesFixtureModule, { logger: false });
    const correlationMiddleware = app.get(CorrelationIdMiddleware);
    app.use(correlationMiddleware.use.bind(correlationMiddleware));
    await app.listen(0, '127.0.0.1');
    const server = app.getHttpServer() as unknown as Readonly<{
      address(): AddressInfo | null | string;
    }>;
    const address = server.address();

    if (address === null || typeof address === 'string') {
      throw new Error('Expected the battery fixture to listen on a TCP port');
    }

    baseUrl = `http://127.0.0.1:${address.port}`;
    ownerToken = tokens.issueAccessToken(owner, 'owner-session').accessToken;
    otherUserToken = tokens.issueAccessToken(otherUser, 'other-session').accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires authentication using the standard error envelope', async () => {
    const response = await fetch(`${baseUrl}/batteries`, {
      headers: { 'x-correlation-id': 'm26-auth-required' },
    });
    const body = (await response.json()) as ErrorEnvelope;

    expect(response.status).toBe(401);
    expect(body).toMatchObject({
      success: false,
      error: { code: 'INVALID_ACCESS_TOKEN', correlationId: 'm26-auth-required' },
      path: '/batteries',
    });
  });

  it('creates an owner-scoped battery with default health and effective values', async () => {
    const invalidResponse = await fetch(`${baseUrl}/drones/1/batteries`, {
      method: 'POST',
      headers: { authorization: `Bearer ${ownerToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Spoofed owner',
        capacityMilliampHours: 5_000,
        ownerId: '2',
      }),
    });
    const response = await fetch(`${baseUrl}/drones/1/batteries`, {
      method: 'POST',
      headers: { authorization: `Bearer ${ownerToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Owner battery', capacityMilliampHours: 5_000 }),
    });
    const body = (await response.json()) as Readonly<{
      effectiveSpecifications: Readonly<{
        healthPercent: string;
        capacity: Readonly<{ effectiveMilliampHours: string }>;
      }>;
      id: string;
      userDroneId: string;
    }>;

    expect(invalidResponse.status).toBe(400);
    expect(response.status).toBe(201);
    expect(body.effectiveSpecifications).toMatchObject({
      healthPercent: '100.00',
      capacity: { effectiveMilliampHours: '5000.000' },
    });
    expect(body.userDroneId).toBe('1');
    expect(store.batteries).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: body.id, userDroneId: '1' })]),
    );
    ownerBatteryId = body.id;
  });

  it('blocks cross-owner assignment, read, update, and archive without revealing the battery', async () => {
    const crossAssignment = await fetch(`${baseUrl}/drones/1/batteries`, {
      method: 'POST',
      headers: { authorization: `Bearer ${otherUserToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Cross-owner assignment', capacityMilliampHours: 5_000 }),
    });
    const headers = { authorization: `Bearer ${otherUserToken}` };
    const [detailResponse, updateResponse, archiveResponse] = await Promise.all([
      fetch(`${baseUrl}/batteries/${ownerBatteryId}`, { headers }),
      fetch(`${baseUrl}/batteries/${ownerBatteryId}`, {
        method: 'PATCH',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({ healthPercent: 80 }),
      }),
      fetch(`${baseUrl}/batteries/${ownerBatteryId}`, { method: 'DELETE', headers }),
    ]);
    const detailBody = (await detailResponse.json()) as ErrorEnvelope;

    expect(crossAssignment.status).toBe(404);
    expect(detailResponse.status).toBe(404);
    expect(updateResponse.status).toBe(404);
    expect(archiveResponse.status).toBe(404);
    expect(detailBody.error.code).toBe('NOT_FOUND');
  });

  it('updates effective values then archives without hard deleting the battery', async () => {
    const updateResponse = await fetch(`${baseUrl}/batteries/${ownerBatteryId}`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${ownerToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ healthPercent: 80 }),
    });
    const updateBody = (await updateResponse.json()) as Readonly<{
      effectiveSpecifications: Readonly<{
        capacity: Readonly<{ effectiveMilliampHours: string }>;
      }>;
    }>;
    const archiveResponse = await fetch(`${baseUrl}/batteries/${ownerBatteryId}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    const listResponse = await fetch(`${baseUrl}/batteries`, {
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    const activeBatteries = (await listResponse.json()) as readonly unknown[];

    expect(updateResponse.status).toBe(200);
    expect(updateBody.effectiveSpecifications.capacity.effectiveMilliampHours).toBe('4000.000');
    expect(archiveResponse.status).toBe(200);
    expect(store.batteries).toHaveLength(1);
    expect(store.batteries[0]?.archivedAt).toBeInstanceOf(Date);
    expect(activeBatteries).toEqual([]);
  });
});
