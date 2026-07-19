import { describe, expect, it } from 'vitest';

import type { WaypointInputDto } from '@api/modules/flight-plans/dto/flight-plan.dto';
import { WaypointType } from '@api/modules/flight-plans/entities/flight-plan.enums';
import { assertCompleteFlightPlanRoute } from '@api/modules/flight-plans/flight-plan-route-validation.service';
import {
  HomePointRequiredException,
  InvalidHomePointException,
  WaypointRequiredException,
} from '@api/modules/flight-plans/flight-plan.exceptions';

const homePoint: WaypointInputDto = {
  order: 0,
  latitude: 10.762622,
  longitude: 106.660172,
  altitudeMeters: 30,
  speedMps: 10,
  hoverSeconds: 0,
  type: WaypointType.HOME,
};

const waypoint: WaypointInputDto = {
  ...homePoint,
  order: 1,
  latitude: 10.772622,
  longitude: 106.670172,
  type: WaypointType.WAYPOINT,
};

describe('flight plan route completeness', () => {
  it('requires exactly one HOME at order zero and one later WAYPOINT', () => {
    expect(() => assertCompleteFlightPlanRoute([homePoint, waypoint])).not.toThrow();
    expect(() => assertCompleteFlightPlanRoute([waypoint, homePoint])).not.toThrow();
    expect(() => assertCompleteFlightPlanRoute([])).toThrow(HomePointRequiredException);
    expect(() => assertCompleteFlightPlanRoute([homePoint])).toThrow(WaypointRequiredException);
    expect(() => assertCompleteFlightPlanRoute([{ ...homePoint, order: 1 }, waypoint])).toThrow(
      InvalidHomePointException,
    );
    expect(() => assertCompleteFlightPlanRoute([homePoint, { ...homePoint, order: 1 }])).toThrow(
      InvalidHomePointException,
    );
  });
});
