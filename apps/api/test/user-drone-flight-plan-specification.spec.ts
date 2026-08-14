import { describe, expect, it } from 'vitest';

import { DroneModelStatus } from '@api/modules/drone-catalog/entities/drone-model.enums';
import { toUserDroneResponse } from '@api/modules/user-drones/dto/user-drone.response';
import type { UserDrone } from '@api/modules/user-drones/entities/user-drone.entity';
import { resolveUserDroneFlightPlanSpecification } from '@api/modules/user-drones/user-drone-flight-plan-specification';

const activeStandardDrone = {
  archivedAt: null,
  createdAt: new Date('2026-08-14T00:00:00.000Z'),
  customSpecs: null,
  displayName: 'Consumer standard drone',
  droneModel: {
    archivedAt: null,
    cruiseSpeedMps: '8.000',
    id: 'model-1',
    manufacturer: 'SkyRoute',
    maxSpeedMps: '12.000',
    maxWindSpeedMps: '8.000',
    modelName: 'Standard',
    nominalFlightMinutes: '20.00',
    status: DroneModelStatus.ACTIVE,
    version: 1,
    weightKg: '1.000',
  },
  id: 'drone-1',
  isCustomConfiguration: false,
  updatedAt: new Date('2026-08-14T00:00:00.000Z'),
} as UserDrone;

describe('user drone flight-plan specification', () => {
  it('exposes the canonical active model speed in the inventory response', () => {
    expect(resolveUserDroneFlightPlanSpecification(activeStandardDrone)).toEqual({
      available: true,
      maximumSpeedMps: 12,
      source: 'STANDARD_MODEL',
    });
    expect(toUserDroneResponse(activeStandardDrone).flightPlanSpecification).toEqual({
      available: true,
      maximumSpeedMps: 12,
      source: 'STANDARD_MODEL',
    });
  });

  it('marks a drone backed by an archived model unavailable without hiding the owned drone', () => {
    const archivedModelDrone = {
      ...activeStandardDrone,
      droneModel: {
        ...activeStandardDrone.droneModel!,
        archivedAt: new Date('2026-08-01T00:00:00.000Z'),
        status: DroneModelStatus.ARCHIVED,
      },
    } as UserDrone;

    expect(resolveUserDroneFlightPlanSpecification(archivedModelDrone)).toEqual({
      available: false,
      reason: 'DRONE_MODEL_UNAVAILABLE',
    });
    expect(toUserDroneResponse(archivedModelDrone)).toMatchObject({
      id: 'drone-1',
      flightPlanSpecification: {
        available: false,
        reason: 'DRONE_MODEL_UNAVAILABLE',
      },
    });
  });

  it('fails closed for incomplete custom configuration', () => {
    const customDrone = {
      ...activeStandardDrone,
      customSpecs: null,
      droneModel: null,
      isCustomConfiguration: true,
    } as UserDrone;

    expect(resolveUserDroneFlightPlanSpecification(customDrone)).toEqual({
      available: false,
      reason: 'SPECIFICATION_INCOMPLETE',
    });
  });
});
