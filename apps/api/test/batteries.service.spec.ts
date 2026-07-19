import { NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { BatteriesService } from '@api/modules/user-drones/batteries.service';
import { BatteryStatus } from '@api/modules/user-drones/entities/user-drone.enums';
import { UserRole } from '@api/modules/users/entities/user.enums';

import {
  createActiveCustomUserDrone,
  createActiveDroneModel,
  createActiveStandardUserDrone,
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

describe('BatteriesService', () => {
  it('creates a battery with default health and standard-drone effective specifications', async () => {
    const { dataSource, store } = createUserDroneDataSource({
      models: [createActiveDroneModel('10')],
      drones: [createActiveStandardUserDrone('1', owner.userId, '10')],
    });
    const service = new BatteriesService(dataSource);

    const response = await service.create(owner, '1', {
      name: 'Standard battery',
      capacityMilliampHours: 5_000,
    });

    expect(response).toMatchObject({
      name: 'Standard battery',
      userDroneId: '1',
      archived: false,
      effectiveSpecifications: {
        healthPercent: '100.00',
        formula: 'nominalValue × healthPercent ÷ 100',
        capacity: {
          nominalMilliampHours: '5000.000',
          effectiveMilliampHours: '5000.000',
          unit: 'mAh',
        },
        flightTimeBasis: {
          nominalMinutes: '25.000',
          effectiveMinutes: '25.000',
          source: 'STANDARD_MODEL',
          unit: 'minutes',
        },
      },
    });
    expect(response).not.toHaveProperty('ownerId');
    expect(store.batteries).toHaveLength(1);
    expect(store.batteries[0]).toMatchObject({
      userDroneId: '1',
      healthPercent: '100.00',
      status: BatteryStatus.ACTIVE,
      archivedAt: null,
    });
  });

  it('uses custom flight-time input and computes health-adjusted values without M9 factors', async () => {
    const { dataSource } = createUserDroneDataSource({
      drones: [createActiveCustomUserDrone('2', owner.userId)],
    });
    const service = new BatteriesService(dataSource);

    const response = await service.create(owner, '2', {
      name: 'Custom battery',
      capacityMilliampHours: 5_000,
      healthPercent: 80,
      cycleCount: 10,
    });

    expect(response.effectiveSpecifications).toEqual({
      healthPercent: '80.00',
      formula: 'nominalValue × healthPercent ÷ 100',
      capacity: {
        nominalMilliampHours: '5000.000',
        effectiveMilliampHours: '4000.000',
        unit: 'mAh',
      },
      flightTimeBasis: {
        nominalMinutes: '28.500',
        effectiveMinutes: '22.800',
        source: 'USER_PROVIDED_CONFIGURATION',
        sourceLabel: 'User-provided configuration',
        unit: 'minutes',
      },
    });
  });

  it('enforces ownership for drone assignment, read, update, and archive', async () => {
    const { dataSource } = createUserDroneDataSource({
      models: [createActiveDroneModel('10')],
      drones: [
        createActiveStandardUserDrone('1', owner.userId, '10'),
        createActiveStandardUserDrone('2', otherUser.userId, '10'),
      ],
    });
    const service = new BatteriesService(dataSource);
    const battery = await service.create(owner, '1', {
      name: 'Private battery',
      capacityMilliampHours: 5_000,
    });

    await expect(
      service.create(owner, '2', { name: 'Cross-owner battery', capacityMilliampHours: 5_000 }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getById(otherUser, battery.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.update(otherUser, battery.id, { name: 'Taken over' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.archive(otherUser, battery.id)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('preserves omitted health, accepts explicit zero, and archives without deleting the record', async () => {
    const { dataSource, store } = createUserDroneDataSource({
      models: [createActiveDroneModel('10')],
      drones: [createActiveStandardUserDrone('1', owner.userId, '10')],
    });
    const service = new BatteriesService(dataSource);
    const created = await service.create(owner, '1', {
      name: 'Lifecycle battery',
      capacityMilliampHours: 5_000,
      healthPercent: 80,
    });

    const renamed = await service.update(owner, created.id, { name: 'Renamed battery' });
    const empty = await service.update(owner, created.id, { healthPercent: 0 });
    const archived = await service.archive(owner, created.id);

    expect(renamed.effectiveSpecifications.healthPercent).toBe('80.00');
    expect(empty.effectiveSpecifications.capacity.effectiveMilliampHours).toBe('0.000');
    expect(empty.effectiveSpecifications.flightTimeBasis.effectiveMinutes).toBe('0.000');
    expect(archived.archived).toBe(true);
    expect(store.batteries).toHaveLength(1);
    expect(store.batteries[0]?.status).toBe(BatteryStatus.ARCHIVED);
    expect(store.batteries[0]?.archivedAt).toBeInstanceOf(Date);
    await expect(service.list(owner)).resolves.toEqual([]);
    await expect(service.getById(owner, created.id)).resolves.toMatchObject({ archived: true });
    await expect(
      service.update(owner, created.id, { name: 'No longer mutable' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
