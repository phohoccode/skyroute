import { DroneModelStatus } from '@api/modules/drone-catalog/entities/drone-model.enums';

import type { UserDrone } from './entities/user-drone.entity';

export type UserDroneFlightPlanSpecificationSource =
  'STANDARD_MODEL' | 'USER_PROVIDED_CONFIGURATION';

export type UserDroneFlightPlanSpecification =
  | Readonly<{
      available: true;
      maximumSpeedMps: number;
      source: UserDroneFlightPlanSpecificationSource;
    }>
  | Readonly<{
      available: false;
      reason: 'DRONE_MODEL_UNAVAILABLE' | 'SPECIFICATION_INCOMPLETE';
    }>;

function asPositiveFiniteNumber(value: number | string | null | undefined): number | null {
  const parsed = typeof value === 'number' ? value : Number(value);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function resolveUserDroneFlightPlanSpecification(
  drone: UserDrone,
): UserDroneFlightPlanSpecification {
  if (drone.isCustomConfiguration) {
    const maximumSpeedMps = asPositiveFiniteNumber(drone.customSpecs?.maxSpeedMps);

    return maximumSpeedMps === null
      ? { available: false, reason: 'SPECIFICATION_INCOMPLETE' }
      : {
          available: true,
          maximumSpeedMps,
          source: 'USER_PROVIDED_CONFIGURATION',
        };
  }

  const model = drone.droneModel;
  if (
    model === null ||
    model === undefined ||
    model.status !== DroneModelStatus.ACTIVE ||
    model.archivedAt !== null
  ) {
    return { available: false, reason: 'DRONE_MODEL_UNAVAILABLE' };
  }

  const maximumSpeedMps = asPositiveFiniteNumber(model.maxSpeedMps);
  return maximumSpeedMps === null
    ? { available: false, reason: 'SPECIFICATION_INCOMPLETE' }
    : { available: true, maximumSpeedMps, source: 'STANDARD_MODEL' };
}
