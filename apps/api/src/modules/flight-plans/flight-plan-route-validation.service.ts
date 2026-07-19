import type { WaypointInputDto } from './dto/flight-plan.dto';
import { WaypointType } from './entities/flight-plan.enums';
import {
  HomePointRequiredException,
  InvalidHomePointException,
  WaypointRequiredException,
} from './flight-plan.exceptions';

export function assertCompleteFlightPlanRoute(waypoints: readonly WaypointInputDto[]): void {
  const homePoints = waypoints.filter((waypoint) => waypoint.type === WaypointType.HOME);

  if (homePoints.length === 0) {
    throw new HomePointRequiredException();
  }

  if (homePoints.length !== 1 || homePoints[0]?.order !== 0) {
    throw new InvalidHomePointException();
  }

  if (!waypoints.some((waypoint) => waypoint.type === WaypointType.WAYPOINT)) {
    throw new WaypointRequiredException();
  }

  if (waypoints.some((waypoint) => waypoint.order > 0 && waypoint.type !== WaypointType.WAYPOINT)) {
    throw new InvalidHomePointException();
  }
}
