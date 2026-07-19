import { NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { DroneModelStatus } from '@api/modules/drone-catalog/entities/drone-model.enums';
import { UserDroneStatus } from '@api/modules/user-drones/entities/user-drone.enums';
import { UserDronesService } from '@api/modules/user-drones/user-drones.service';
import { UserRole } from '@api/modules/users/entities/user.enums';

import {
  createActiveDroneModel,
  createUserDroneDataSource,
} from './support/user-drone-data-source';

const owner: AuthenticatedPrincipal = {
  userId: '1',
  sessionId: 'owner-session',
  role: UserRole.USER,
};
const otherUser: AuthenticatedPrincipal = {
  userId: '2',
  sessionId: 'other-session',
  role: UserRole.USER,
};
const customSpecs = {
  weightKg: 1.2,
  cruiseSpeedMps: 12,
  maxSpeedMps: 18,
  maxWindSpeedMps: 10,
  nominalFlightMinutes: 28,
};

describe('UserDronesService', () => {
  it('creates standard and custom drones as owner-scoped, complete configurations', async () => {
    const { dataSource, store } = createUserDroneDataSource({
      models: [createActiveDroneModel('10')],
    });
    const service = new UserDronesService(dataSource);

    const standard = await service.create(owner, {
      displayName: 'Surveyor',
      droneModelId: '10',
    });
    const custom = await service.create(owner, { displayName: 'Field build', customSpecs });

    expect(standard.configuration).toMatchObject({ type: 'STANDARD', droneModel: { id: '10' } });
    expect(custom.configuration).toMatchObject({
      type: 'CUSTOM',
      label: 'User-provided configuration',
      specs: customSpecs,
    });
    expect(store.drones).toHaveLength(2);
    expect(store.drones).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ownerId: owner.userId,
          droneModelId: '10',
          isCustomConfiguration: false,
          customSpecs: null,
        }),
        expect.objectContaining({
          ownerId: owner.userId,
          droneModelId: null,
          isCustomConfiguration: true,
          customSpecs,
        }),
      ]),
    );
  });

  it('enforces ownership for detail, update, and archive operations', async () => {
    const { dataSource } = createUserDroneDataSource({ models: [createActiveDroneModel('10')] });
    const service = new UserDronesService(dataSource);
    const drone = await service.create(owner, { displayName: 'Private drone', droneModelId: '10' });

    await expect(service.getById(otherUser, drone.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.update(otherUser, drone.id, { displayName: 'Taken over' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.archive(otherUser, drone.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getById(owner, drone.id)).resolves.toMatchObject({
      displayName: 'Private drone',
    });
  });

  it('atomically replaces obsolete configuration data when changing modes', async () => {
    const { dataSource, store } = createUserDroneDataSource({
      models: [createActiveDroneModel('10'), createActiveDroneModel('11', 'Scout')],
    });
    const service = new UserDronesService(dataSource);
    const created = await service.create(owner, { displayName: 'Convertible', droneModelId: '10' });

    const custom = await service.update(owner, created.id, { customSpecs });
    const afterCustom = store.drones[0];
    expect(custom.configuration).toMatchObject({ type: 'CUSTOM', specs: customSpecs });
    expect(afterCustom).toMatchObject({
      droneModelId: null,
      isCustomConfiguration: true,
      customSpecs,
    });

    const standard = await service.update(owner, created.id, { droneModelId: '11' });
    const afterStandard = store.drones[0];
    expect(standard.configuration).toMatchObject({ type: 'STANDARD', droneModel: { id: '11' } });
    expect(afterStandard).toMatchObject({
      droneModelId: '11',
      isCustomConfiguration: false,
      customSpecs: null,
    });
  });

  it('archives without hard deletion and excludes archived drones from the active list', async () => {
    const { dataSource, store } = createUserDroneDataSource({
      models: [createActiveDroneModel('10')],
    });
    const service = new UserDronesService(dataSource);
    const created = await service.create(owner, { displayName: 'Archive me', droneModelId: '10' });

    const archived = await service.archive(owner, created.id);

    expect(archived.archived).toBe(true);
    expect(store.drones).toHaveLength(1);
    expect(store.drones[0]?.status).toBe(UserDroneStatus.ARCHIVED);
    expect(store.drones[0]?.archivedAt).toBeInstanceOf(Date);
    await expect(service.list(owner)).resolves.toEqual([]);
    await expect(service.getById(owner, created.id)).resolves.toMatchObject({ archived: true });
    await expect(
      service.update(owner, created.id, { displayName: 'No longer mutable' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('does not permit inactive or archived catalog models for a user drone', async () => {
    const inactive = createActiveDroneModel('10');
    inactive.status = DroneModelStatus.INACTIVE;
    const archived = createActiveDroneModel('11');
    archived.status = DroneModelStatus.ARCHIVED;
    archived.archivedAt = new Date();
    const { dataSource } = createUserDroneDataSource({ models: [inactive, archived] });
    const service = new UserDronesService(dataSource);

    await expect(
      service.create(owner, { displayName: 'Inactive model', droneModelId: inactive.id }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.create(owner, { displayName: 'Archived model', droneModelId: archived.id }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
