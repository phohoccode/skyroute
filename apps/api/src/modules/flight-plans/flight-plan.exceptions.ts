import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import { API_ERROR_CODES } from '@api/common/http/api-error-response';

export class FlightPlanNotFoundException extends NotFoundException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_NOT_FOUND,
      message: 'Flight plan was not found',
    });
  }
}

export class UserDroneUnavailableException extends NotFoundException {
  public constructor() {
    super({
      code: API_ERROR_CODES.USER_DRONE_UNAVAILABLE,
      message: 'The selected drone is unavailable',
    });
  }
}

export class BatteryUnavailableException extends NotFoundException {
  public constructor() {
    super({
      code: API_ERROR_CODES.BATTERY_UNAVAILABLE,
      message: 'The selected battery is unavailable',
    });
  }
}

export class BatteryDroneMismatchException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.BATTERY_DRONE_MISMATCH,
      message: 'The selected battery does not belong to the selected drone',
    });
  }
}

export class FlightPlanArchivedException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FLIGHT_PLAN_ARCHIVED,
      message: 'Archived flight plans cannot be changed',
    });
  }
}

export class RouteVersionConflictException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ROUTE_VERSION_CONFLICT,
      message: 'The flight plan route has changed. Reload and try again.',
    });
  }
}

export class FlightPlanReadyEligibilityException extends ConflictException {
  public constructor(code: keyof typeof API_ERROR_CODES, message: string) {
    super({ code: API_ERROR_CODES[code], message });
  }
}

export class HomePointRequiredException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.HOME_POINT_REQUIRED,
      message: 'A route must include one Home Point at order 0',
    });
  }
}

export class InvalidHomePointException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.INVALID_HOME_POINT,
      message: 'The Home Point must be the only HOME waypoint at order 0',
    });
  }
}

export class WaypointRequiredException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.WAYPOINT_REQUIRED,
      message: 'A route must include at least one waypoint after the Home Point',
    });
  }
}

export class DroneSpecificationUnavailableException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.DRONE_SPECIFICATION_UNAVAILABLE,
      message: 'The selected drone does not have an active maximum-speed specification',
    });
  }
}

export class WaypointSpeedExceedsDroneLimitException extends BadRequestException {
  public constructor(order: number, maximumSpeedMps: number, source: string) {
    super({
      code: API_ERROR_CODES.WAYPOINT_SPEED_EXCEEDS_DRONE_LIMIT,
      message: `Waypoint order ${order} exceeds the configured maximum speed of ${maximumSpeedMps.toFixed(3)} m/s (${source})`,
    });
  }
}

export class RouteIncompleteException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ROUTE_INCOMPLETE,
      message: 'Route calculation requires one Home Point and at least one waypoint.',
    });
  }
}

export class RouteGeometryInvalidException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ROUTE_GEOMETRY_INVALID,
      message: 'The saved route geometry is invalid and cannot be calculated.',
    });
  }
}

export class InvalidSegmentSpeedException extends BadRequestException {
  public constructor(order: number) {
    super({
      code: API_ERROR_CODES.INVALID_SEGMENT_SPEED,
      message: `Waypoint order ${order} has an invalid segment speed.`,
    });
  }
}

export class RouteCalculationFailedException extends InternalServerErrorException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ROUTE_CALCULATION_FAILED,
      message: 'The route calculation could not be completed. Try again.',
    });
  }
}
