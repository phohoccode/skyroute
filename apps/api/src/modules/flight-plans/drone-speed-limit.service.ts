import type { UserDrone } from '@api/modules/user-drones/entities/user-drone.entity';
import {
  resolveUserDroneFlightPlanSpecification,
  type UserDroneFlightPlanSpecificationSource,
} from '@api/modules/user-drones/user-drone-flight-plan-specification';

import type { WaypointInputDto } from './dto/flight-plan.dto';
import {
  DroneSpecificationUnavailableException,
  WaypointSpeedExceedsDroneLimitException,
} from './flight-plan.exceptions';

export type DroneSpeedLimitSource = UserDroneFlightPlanSpecificationSource;

export type DroneSpeedLimit = Readonly<{
  maximumSpeedMps: number;
  source: DroneSpeedLimitSource;
}>;

export type StoredWaypointSpeed = Readonly<{
  order: number;
  speedMps: number;
}>;

export function resolveDroneSpeedLimit(drone: UserDrone): DroneSpeedLimit {
  const specification = resolveUserDroneFlightPlanSpecification(drone);
  if (!specification.available) {
    throw new DroneSpecificationUnavailableException();
  }

  return {
    maximumSpeedMps: specification.maximumSpeedMps,
    source: specification.source,
  };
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
