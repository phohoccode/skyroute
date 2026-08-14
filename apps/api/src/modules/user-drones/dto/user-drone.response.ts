import type { DroneModel } from '@api/modules/drone-catalog/entities/drone-model.entity';

import type { CustomDroneSpecs } from '../entities/user-drone.entity';
import type { UserDrone } from '../entities/user-drone.entity';
import {
  resolveUserDroneFlightPlanSpecification,
  type UserDroneFlightPlanSpecification,
} from '../user-drone-flight-plan-specification';

type StandardDroneConfiguration = Readonly<{
  droneModel: Readonly<{
    cruiseSpeedMps: string;
    id: string;
    manufacturer: string;
    maxSpeedMps: string;
    maxWindSpeedMps: string;
    modelName: string;
    nominalFlightMinutes: string;
    version: number;
    weightKg: string;
  }>;
  type: 'STANDARD';
}>;

type CustomDroneConfiguration = Readonly<{
  label: 'User-provided configuration';
  specs: CustomDroneSpecs;
  type: 'CUSTOM';
}>;

export type UserDroneResponse = Readonly<{
  archived: boolean;
  configuration: CustomDroneConfiguration | StandardDroneConfiguration;
  createdAt: Date;
  displayName: string;
  flightPlanSpecification: UserDroneFlightPlanSpecification;
  id: string;
  updatedAt: Date;
}>;

function toStandardConfiguration(model: DroneModel): StandardDroneConfiguration {
  return {
    type: 'STANDARD',
    droneModel: {
      id: model.id,
      manufacturer: model.manufacturer,
      modelName: model.modelName,
      weightKg: model.weightKg,
      cruiseSpeedMps: model.cruiseSpeedMps,
      maxSpeedMps: model.maxSpeedMps,
      maxWindSpeedMps: model.maxWindSpeedMps,
      nominalFlightMinutes: model.nominalFlightMinutes,
      version: model.version,
    },
  };
}

export function toUserDroneResponse(drone: UserDrone): UserDroneResponse {
  const flightPlanSpecification = resolveUserDroneFlightPlanSpecification(drone);

  if (drone.isCustomConfiguration) {
    if (drone.customSpecs === null) {
      throw new Error('Custom user drone is missing custom specifications');
    }

    return {
      id: drone.id,
      displayName: drone.displayName,
      archived: drone.archivedAt !== null,
      flightPlanSpecification,
      configuration: {
        type: 'CUSTOM',
        label: 'User-provided configuration',
        specs: drone.customSpecs,
      },
      createdAt: drone.createdAt,
      updatedAt: drone.updatedAt,
    };
  }

  if (drone.droneModel === null) {
    throw new Error('Standard user drone is missing its drone model');
  }

  return {
    id: drone.id,
    displayName: drone.displayName,
    archived: drone.archivedAt !== null,
    flightPlanSpecification,
    configuration: toStandardConfiguration(drone.droneModel),
    createdAt: drone.createdAt,
    updatedAt: drone.updatedAt,
  };
}
