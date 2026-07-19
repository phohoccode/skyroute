import { DroneModelStatus } from '@api/modules/drone-catalog/entities/drone-model.enums';
import type { UserDrone } from '@api/modules/user-drones/entities/user-drone.entity';

import type { WaypointInputDto } from './dto/flight-plan.dto';
import {
  DroneSpecificationUnavailableException,
  WaypointSpeedExceedsDroneLimitException,
} from './flight-plan.exceptions';

export type DroneSpeedLimitSource = 'STANDARD_MODEL' | 'USER_PROVIDED_CONFIGURATION';

export type DroneSpeedLimit = Readonly<{
  maximumSpeedMps: number;
  source: DroneSpeedLimitSource;
}>;

export type StoredWaypointSpeed = Readonly<{
  order: number;
  speedMps: number;
}>;

function asPositiveFiniteNumber(value: number | string | null | undefined): number | null {
  const parsed = typeof value === 'number' ? value : Number(value);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function resolveDroneSpeedLimit(drone: UserDrone): DroneSpeedLimit {
  if (drone.isCustomConfiguration) {
    const maximumSpeedMps = asPositiveFiniteNumber(drone.customSpecs?.maxSpeedMps);

    if (maximumSpeedMps === null) {
      throw new DroneSpecificationUnavailableException();
    }

    return { maximumSpeedMps, source: 'USER_PROVIDED_CONFIGURATION' };
  }

  const model = drone.droneModel;
  const maximumSpeedMps = asPositiveFiniteNumber(model?.maxSpeedMps);
  if (
    model === null ||
    model === undefined ||
    model.status !== DroneModelStatus.ACTIVE ||
    model.archivedAt !== null ||
    maximumSpeedMps === null
  ) {
    throw new DroneSpecificationUnavailableException();
  }

  return { maximumSpeedMps, source: 'STANDARD_MODEL' };
}

export function assertWaypointSpeedsWithinDroneLimit(
  drone: UserDrone,
  waypoints: readonly WaypointInputDto[] | readonly StoredWaypointSpeed[],
): DroneSpeedLimit {
  const limit = resolveDroneSpeedLimit(drone);

  for (const waypoint of waypoints) {
    if (waypoint.speedMps > limit.maximumSpeedMps) {
      throw new WaypointSpeedExceedsDroneLimitException(
        waypoint.order,
        limit.maximumSpeedMps,
        limit.source,
      );
    }
  }

  return limit;
}
