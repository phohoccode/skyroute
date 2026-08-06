import { describe, expect, it } from 'vitest';

import {
  createFlightPlanFormValues,
  createFlightPlanRoutePoint,
} from '@web/features/flight-plans/components/flight-plan-wizard-values';
import type { FlightPlan } from '@web/features/flight-plans/types';

function persistedPlan(): FlightPlan {
  return {
    archived: false,
    batteryId: '11',
    batteryName: 'Main battery',
    createdAt: '2026-01-01T00:00:00.000Z',
    id: '7',
    name: 'Hydrated route',
    reservePercent: '30.00',
    routeComplete: true,
    routeVersion: 4,
    scheduledAt: '2030-01-01T10:00:00.000Z',
    status: 'DRAFT',
    updatedAt: '2026-01-01T00:00:00.000Z',
    userDroneId: '10',
    userDroneName: 'Survey drone',
    waypoints: [
      {
        altitudeMeters: '12.500',
        hoverSeconds: '1.50',
        id: '100',
        latitude: 16,
        longitude: 108,
        order: 0,
        speedMps: '4.250',
        type: 'HOME',
      },
    ],
  };
}

describe('flight plan wizard values', () => {
  it('hydrates persisted metadata and route values without losing the selected battery', () => {
    const values = createFlightPlanFormValues(persistedPlan());

    expect(values).toMatchObject({
      batteryId: '11',
      name: 'Hydrated route',
      reservePercent: 30,
      userDroneId: '10',
    });
    expect(values.waypoints[0]).toMatchObject({
      altitudeMeters: 12.5,
      hoverSeconds: 1.5,
      latitude: 16,
      longitude: 108,
      speedMps: 4.25,
      type: 'HOME',
    });
  });

  it('assigns stable client-only identities without mutating route coordinates', () => {
    const first = createFlightPlanRoutePoint('HOME', 108, 16);
    const second = createFlightPlanRoutePoint('WAYPOINT', 109, 17);

    expect(first).toMatchObject({ latitude: 16, longitude: 108, type: 'HOME' });
    expect(second).toMatchObject({ latitude: 17, longitude: 109, type: 'WAYPOINT' });
    expect(first.clientId).not.toBe(second.clientId);
  });
});
