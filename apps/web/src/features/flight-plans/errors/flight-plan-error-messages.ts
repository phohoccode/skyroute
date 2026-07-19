import { ApiClientError } from '@web/features/auth/api/api-client';

export type FlightPlanAction = 'archive' | 'calculate' | 'clone' | 'load' | 'save';

export function isRouteVersionConflict(error: unknown): boolean {
  return error instanceof ApiClientError && error.options.code === 'ROUTE_VERSION_CONFLICT';
}

export function getFlightPlanErrorMessage(error: unknown, action: FlightPlanAction): string {
  if (error instanceof ApiClientError) {
    switch (error.options.code) {
      case 'AUTHENTICATION_REQUIRED':
      case 'INVALID_ACCESS_TOKEN':
        return 'Your session has expired. Sign in again to continue.';
      case 'FLIGHT_PLAN_ARCHIVED':
        return 'This flight plan was archived and can no longer be changed.';
      case 'FLIGHT_PLAN_NOT_FOUND':
        return 'This flight plan is no longer available.';
      case 'ROUTE_VERSION_CONFLICT':
        return 'This flight plan was changed elsewhere. Reload the latest version before saving.';
      case 'ROUTE_INCOMPLETE':
        return 'Save a Home Point and at least one waypoint before calculating the route.';
      case 'ROUTE_GEOMETRY_INVALID':
        return 'The saved route geometry is invalid. Review the route and save it again.';
      case 'INVALID_SEGMENT_SPEED':
        return 'A waypoint speed is invalid. Review the route speeds and save it again.';
      case 'USER_DRONE_UNAVAILABLE':
        return 'The selected drone is no longer available. Choose another active drone.';
      case 'BATTERY_UNAVAILABLE':
        return 'The selected battery is no longer available. Choose another active battery.';
      case 'BATTERY_DRONE_MISMATCH':
        return 'Choose a battery assigned to the selected drone.';
      case 'HOME_POINT_REQUIRED':
      case 'INVALID_HOME_POINT':
        return 'Set exactly one Home Point at the start of the route.';
      case 'WAYPOINT_REQUIRED':
        return 'Add at least one waypoint after the Home Point.';
      case 'WAYPOINT_SPEED_EXCEEDS_DRONE_LIMIT':
        return 'One or more waypoint speeds exceed the selected drone limit.';
      case 'DRONE_SPECIFICATION_UNAVAILABLE':
        return 'The selected drone no longer has an active speed specification.';
      case 'API_NOT_CONFIGURED':
        return 'The application API is not configured. Contact the administrator.';
      default:
        if (error.options.status === 0) {
          return 'Network unavailable. Check your connection and try again.';
        }
        if (error.options.status >= 500) {
          return 'The service is temporarily unavailable. Try again shortly.';
        }
    }
  }

  const actionLabel: Record<FlightPlanAction, string> = {
    archive: 'archive the flight plan',
    calculate: 'calculate the route',
    clone: 'clone the flight plan',
    load: 'load flight plans',
    save: 'save the flight plan',
  };
  return `We could not ${actionLabel[action]}. Try again.`;
}
