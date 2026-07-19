import { describe, expect, it } from 'vitest';

import { DroneModelStatus } from '@api/modules/drone-catalog/entities/drone-model.enums';
import { WaypointType } from '@api/modules/flight-plans/entities/flight-plan.enums';
import {
  assertWaypointSpeedsWithinDroneLimit,
  resolveDroneSpeedLimit,
} from '@api/modules/flight-plans/drone-speed-limit.service';
import {
  DroneSpecificationUnavailableException,
  WaypointSpeedExceedsDroneLimitException,
} from '@api/modules/flight-plans/flight-plan.exceptions';
import type { UserDrone } from '@api/modules/user-drones/entities/user-drone.entity';

const standardDrone = {
  isCustomConfiguration: false,
  customSpecs: null,
  droneModel: {
    archivedAt: null,
    maxSpeedMps: '12.000',
    status: DroneModelStatus.ACTIVE,
  },
} as UserDrone;

const customDrone = {
  isCustomConfiguration: true,
  customSpecs: { maxSpeedMps: 15 },
  droneModel: null,
} as UserDrone;

const route = [
  {
    order: 0,
    latitude: 10,
    longitude: 106,
    altitudeMeters: 30,
    speedMps: 12,
    hoverSeconds: 0,
    type: WaypointType.HOME,
  },
];

describe('drone speed limit validation', () => {
  it('uses the active standard model maximum speed', () => {
    expect(resolveDroneSpeedLimit(standardDrone)).toEqual({
      maximumSpeedMps: 12,
      source: 'STANDARD_MODEL',
    });
    expect(() => assertWaypointSpeedsWithinDroneLimit(standardDrone, route)).not.toThrow();
    expect(() =>
      assertWaypointSpeedsWithinDroneLimit(standardDrone, [{ ...route[0], speedMps: 12.001 }]),
    ).toThrow(WaypointSpeedExceedsDroneLimitException);
  });

  it('uses custom configuration without presenting it as a manufacturer limit', () => {
    expect(resolveDroneSpeedLimit(customDrone)).toEqual({
      maximumSpeedMps: 15,
      source: 'USER_PROVIDED_CONFIGURATION',
    });
  });

  it('fails closed for inactive models and incomplete custom specifications', () => {
    expect(() =>
      resolveDroneSpeedLimit({
        ...standardDrone,
        droneModel: { ...standardDrone.droneModel!, status: DroneModelStatus.INACTIVE },
      }),
    ).toThrow(DroneSpecificationUnavailableException);
    expect(() => resolveDroneSpeedLimit({ ...customDrone, customSpecs: null })).toThrow(
      DroneSpecificationUnavailableException,
    );
  });
});
