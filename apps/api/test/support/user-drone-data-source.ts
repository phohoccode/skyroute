import type { DataSource, EntityManager } from 'typeorm';

import { DroneModel } from '@api/modules/drone-catalog/entities/drone-model.entity';
import { DroneModelStatus } from '@api/modules/drone-catalog/entities/drone-model.enums';
import { Battery } from '@api/modules/user-drones/entities/battery.entity';
import { UserDrone } from '@api/modules/user-drones/entities/user-drone.entity';
import {
  type BatteryStatus,
  type UserDroneStatus,
  UserDroneStatus as UserDroneStatusValue,
} from '@api/modules/user-drones/entities/user-drone.enums';

type QueryParameters = Readonly<Record<string, unknown>>;

export type UserDroneStore = {
  batteries: Battery[];
  drones: UserDrone[];
  models: DroneModel[];
};

function loadDroneModel(drone: UserDrone, models: readonly DroneModel[]): UserDrone {
  drone.droneModel =
    drone.droneModelId === null
      ? null
      : (models.find((model) => model.id === drone.droneModelId) ?? null);

  return drone;
}

function createUserDroneQueryBuilder(store: UserDroneStore) {
  let parameters: QueryParameters = {};

  const matchingDrones = (): UserDrone[] => {
    const id = typeof parameters.id === 'string' ? parameters.id : undefined;
    const ownerId = typeof parameters.ownerId === 'string' ? parameters.ownerId : undefined;
    const status = parameters.status as UserDroneStatus | undefined;

    return store.drones
      .filter((drone) => {
        return (
          (id === undefined || drone.id === id) &&
          (ownerId === undefined || drone.ownerId === ownerId) &&
          (status === undefined || drone.status === status) &&
          (!('status' in parameters) || drone.archivedAt === null)
        );
      })
      .map((drone) => loadDroneModel(drone, store.models));
  };

  const queryBuilder = {
    addOrderBy: () => queryBuilder,
    andWhere: (_condition: string, nextParameters?: QueryParameters) => {
      parameters = { ...parameters, ...nextParameters };
      return queryBuilder;
    },
    getMany: () =>
      Promise.resolve(
        matchingDrones().toSorted((left, right) => {
          const createdAtDifference = right.createdAt.getTime() - left.createdAt.getTime();

          return createdAtDifference !== 0
            ? createdAtDifference
            : Number(right.id) - Number(left.id);
        }),
      ),
    getOne: () => Promise.resolve(matchingDrones()[0] ?? null),
    leftJoinAndSelect: () => queryBuilder,
    orderBy: () => queryBuilder,
    setLock: () => queryBuilder,
    where: (_condition: string, nextParameters?: QueryParameters) => {
      parameters = { ...parameters, ...nextParameters };
      return queryBuilder;
    },
  };

  return queryBuilder;
}

function createDroneModelQueryBuilder(store: UserDroneStore) {
  let parameters: QueryParameters = {};

  const queryBuilder = {
    andWhere: (_condition: string, nextParameters?: QueryParameters) => {
      parameters = { ...parameters, ...nextParameters };
      return queryBuilder;
    },
    getOne: () => {
      const id = typeof parameters.id === 'string' ? parameters.id : undefined;
      const status = parameters.status as DroneModelStatus | undefined;

      return Promise.resolve(
        store.models.find((model) => {
          return (
            (id === undefined || model.id === id) &&
            (status === undefined || model.status === status) &&
            model.archivedAt === null
          );
        }) ?? null,
      );
    },
    where: (_condition: string, nextParameters?: QueryParameters) => {
      parameters = { ...parameters, ...nextParameters };
      return queryBuilder;
    },
  };

  return queryBuilder;
}

function loadBatteryRelations(battery: Battery, store: UserDroneStore): Battery {
  const userDrone = store.drones.find((drone) => drone.id === battery.userDroneId) ?? null;

  if (userDrone === null) {
    throw new Error('Battery test fixture is missing its user drone');
  }

  battery.userDrone = loadDroneModel(userDrone, store.models);

  return battery;
}

function createBatteryQueryBuilder(store: UserDroneStore) {
  let parameters: QueryParameters = {};

  const matchingBatteries = (): Battery[] => {
    const id = typeof parameters.id === 'string' ? parameters.id : undefined;
    const ownerId = typeof parameters.ownerId === 'string' ? parameters.ownerId : undefined;
    const droneStatus = parameters.droneStatus as UserDroneStatus | undefined;
    const batteryStatus = parameters.batteryStatus as BatteryStatus | undefined;

    return store.batteries
      .map((battery) => loadBatteryRelations(battery, store))
      .filter((battery) => {
        const drone = battery.userDrone;

        return (
          (id === undefined || battery.id === id) &&
          (ownerId === undefined || drone.ownerId === ownerId) &&
          (droneStatus === undefined || drone.status === droneStatus) &&
          (batteryStatus === undefined || battery.status === batteryStatus) &&
          (!('droneStatus' in parameters) || drone.archivedAt === null) &&
          (!('batteryStatus' in parameters) || battery.archivedAt === null)
        );
      });
  };

  const queryBuilder = {
    addOrderBy: () => queryBuilder,
    andWhere: (_condition: string, nextParameters?: QueryParameters) => {
      parameters = { ...parameters, ...nextParameters };
      return queryBuilder;
    },
    getMany: () =>
      Promise.resolve(
        matchingBatteries().toSorted((left, right) => {
          const createdAtDifference = right.createdAt.getTime() - left.createdAt.getTime();

          return createdAtDifference !== 0
            ? createdAtDifference
            : Number(right.id) - Number(left.id);
        }),
      ),
    getOne: () => Promise.resolve(matchingBatteries()[0] ?? null),
    innerJoinAndSelect: () => queryBuilder,
    leftJoinAndSelect: () => queryBuilder,
    orderBy: () => queryBuilder,
    setLock: () => queryBuilder,
    where: (_condition: string, nextParameters?: QueryParameters) => {
      parameters = { ...parameters, ...nextParameters };
      return queryBuilder;
    },
  };

  return queryBuilder;
}

export function createUserDroneDataSource(initialStore: Partial<UserDroneStore> = {}): Readonly<{
  dataSource: DataSource;
  store: UserDroneStore;
}> {
  const store: UserDroneStore = {
    batteries: initialStore.batteries ?? [],
    drones: initialStore.drones ?? [],
    models: initialStore.models ?? [],
  };
  let nextBatteryId = store.batteries.length + 1;
  let nextDroneId = store.drones.length + 1;

  const userDroneRepository = {
    create: (input: Partial<UserDrone>) => Object.assign(new UserDrone(), input),
    createQueryBuilder: () => createUserDroneQueryBuilder(store),
    save: (drone: UserDrone) => {
      const now = new Date();

      if (drone.id === undefined || drone.id.length === 0) {
        drone.id = String(nextDroneId++);
        drone.createdAt = now;
        store.drones.push(drone);
      }

      drone.updatedAt = now;
      loadDroneModel(drone, store.models);
      return Promise.resolve(drone);
    },
  };
  const droneModelRepository = {
    createQueryBuilder: () => createDroneModelQueryBuilder(store),
  };
  const batteryRepository = {
    create: (input: Partial<Battery>) => Object.assign(new Battery(), input),
    createQueryBuilder: () => createBatteryQueryBuilder(store),
    save: (battery: Battery) => {
      const now = new Date();

      if (battery.id === undefined || battery.id.length === 0) {
        battery.id = String(nextBatteryId++);
        battery.createdAt = now;
        store.batteries.push(battery);
      }

      battery.updatedAt = now;
      loadBatteryRelations(battery, store);
      return Promise.resolve(battery);
    },
  };
  const manager = {
    getRepository: (target: unknown) => {
      if (target === UserDrone) {
        return userDroneRepository;
      }

      if (target === DroneModel) {
        return droneModelRepository;
      }

      if (target === Battery) {
        return batteryRepository;
      }

      throw new Error('Unexpected repository target in user drone test data source');
    },
  } as unknown as EntityManager;
  const dataSource = {
    getRepository: manager.getRepository.bind(manager),
    manager,
    transaction: <T>(callback: (transactionManager: EntityManager) => Promise<T>) =>
      callback(manager),
  } as unknown as DataSource;

  return { dataSource, store };
}

export function createActiveDroneModel(id: string, modelName = 'Surveyor'): DroneModel {
  return Object.assign(new DroneModel(), {
    id,
    manufacturer: 'SkyRoute Demo',
    modelName,
    weightKg: '1.000',
    cruiseSpeedMps: '10.000',
    maxSpeedMps: '15.000',
    maxWindSpeedMps: '10.000',
    nominalFlightMinutes: '25.00',
    version: 1,
    status: DroneModelStatus.ACTIVE,
    archivedAt: null,
    createdAt: new Date('2026-07-19T00:00:00.000Z'),
    updatedAt: new Date('2026-07-19T00:00:00.000Z'),
    userDrones: [],
  });
}

export function createActiveStandardUserDrone(
  id: string,
  ownerId: string,
  droneModelId: string,
): UserDrone {
  return Object.assign(new UserDrone(), {
    id,
    ownerId,
    droneModelId,
    displayName: 'Standard drone',
    isCustomConfiguration: false,
    customSpecs: null,
    status: UserDroneStatusValue.ACTIVE,
    archivedAt: null,
    createdAt: new Date('2026-07-19T00:00:00.000Z'),
    updatedAt: new Date('2026-07-19T00:00:00.000Z'),
    batteries: [],
  });
}

export function createActiveCustomUserDrone(id: string, ownerId: string): UserDrone {
  return Object.assign(new UserDrone(), {
    id,
    ownerId,
    droneModelId: null,
    displayName: 'Custom drone',
    isCustomConfiguration: true,
    customSpecs: {
      weightKg: 1.2,
      cruiseSpeedMps: 12,
      maxSpeedMps: 18,
      maxWindSpeedMps: 10,
      nominalFlightMinutes: 28.5,
    },
    status: UserDroneStatusValue.ACTIVE,
    archivedAt: null,
    createdAt: new Date('2026-07-19T00:00:00.000Z'),
    updatedAt: new Date('2026-07-19T00:00:00.000Z'),
    batteries: [],
  });
}
