import { describe, expect, it } from 'vitest';

import {
  createFlightPlanSchema,
  listFlightPlansSchema,
  replaceWaypointsSchema,
  updateFlightPlanSchema,
} from '@api/modules/flight-plans/dto/flight-plan.dto';
import { WaypointType } from '@api/modules/flight-plans/entities/flight-plan.enums';

describe('flight plan DTOs', () => {
  it('applies bounded server-side pagination defaults', () => {
    expect(listFlightPlansSchema.parse({})).toMatchObject({ page: 1, pageSize: 20 });
    expect(listFlightPlansSchema.safeParse({ page: 0 }).success).toBe(false);
    expect(listFlightPlansSchema.safeParse({ pageSize: 101 }).success).toBe(false);
  });

  it('accepts only create fields owned by the server', () => {
    expect(
      createFlightPlanSchema.parse({
        name: '  Morning survey  ',
        userDroneId: '1',
        batteryId: '2',
        scheduledAt: '2030-01-01T10:00:00.000Z',
      }),
    ).toMatchObject({ name: 'Morning survey' });
    expect(
      createFlightPlanSchema.safeParse({
        name: 'Spoofed plan',
        userDroneId: '1',
        batteryId: '2',
        scheduledAt: '2030-01-01T10:00:00.000Z',
        ownerId: '9',
      }).success,
    ).toBe(false);
  });

  it('requires expectedRouteVersion only for analysis-input updates', () => {
    expect(updateFlightPlanSchema.safeParse({ name: 'Renamed plan' }).success).toBe(true);
    expect(
      updateFlightPlanSchema.safeParse({
        scheduledAt: '2030-01-02T10:00:00.000Z',
      }).success,
    ).toBe(false);
    expect(
      updateFlightPlanSchema.safeParse({
        scheduledAt: '2030-01-02T10:00:00.000Z',
        expectedRouteVersion: 0,
      }).success,
    ).toBe(true);
    expect(
      updateFlightPlanSchema.safeParse({ name: 'Renamed plan', expectedRouteVersion: 0 }).success,
    ).toBe(false);
  });

  it('accepts saved reserve percentages from 0 through 100 with two decimal places', () => {
    for (const reservePercent of [0, 1, 19, 20, 21, 30, 50, 80, 99, 100, 20.5, 20.25]) {
      expect(
        updateFlightPlanSchema.safeParse({ expectedRouteVersion: 0, reservePercent }).success,
      ).toBe(true);
    }
    for (const reservePercent of [-1, 100.01, 20.123, '20', Number.NaN]) {
      expect(
        updateFlightPlanSchema.safeParse({ expectedRouteVersion: 0, reservePercent }).success,
      ).toBe(false);
    }
  });

  it('requires replacement waypoints to use contiguous zero-based order', () => {
    const base = {
      expectedRouteVersion: 0,
      waypoints: [
        {
          order: 0,
          latitude: 10.762622,
          longitude: 106.660172,
          altitudeMeters: 30,
          speedMps: 10,
          hoverSeconds: 0,
          type: WaypointType.HOME,
        },
      ],
    };

    expect(replaceWaypointsSchema.safeParse(base).success).toBe(true);
    expect(
      replaceWaypointsSchema.safeParse({
        ...base,
        waypoints: [...base.waypoints, { ...base.waypoints[0], order: 0 }],
      }).success,
    ).toBe(false);
    expect(
      replaceWaypointsSchema.safeParse({
        ...base,
        waypoints: [{ ...base.waypoints[0], order: 1 }],
      }).success,
    ).toBe(false);
    expect(
      replaceWaypointsSchema.safeParse({
        ...base,
        waypoints: [{ ...base.waypoints[0], type: 'UNTRUSTED' }],
      }).success,
    ).toBe(false);
  });

  it('enforces documented storage-safe numeric limits and number-only input', () => {
    const waypoint = {
      order: 0,
      latitude: 10.762622,
      longitude: 106.660172,
      altitudeMeters: 10_000,
      speedMps: 200,
      hoverSeconds: 86_400,
      type: WaypointType.HOME,
    };

    expect(
      replaceWaypointsSchema.safeParse({ expectedRouteVersion: 0, waypoints: [waypoint] }).success,
    ).toBe(true);
    expect(
      replaceWaypointsSchema.safeParse({
        expectedRouteVersion: 0,
        waypoints: [{ ...waypoint, altitudeMeters: 10_000.001 }],
      }).success,
    ).toBe(false);
    expect(
      replaceWaypointsSchema.safeParse({
        expectedRouteVersion: 0,
        waypoints: [{ ...waypoint, speedMps: 200.001 }],
      }).success,
    ).toBe(false);
    expect(
      replaceWaypointsSchema.safeParse({
        expectedRouteVersion: 0,
        waypoints: [{ ...waypoint, hoverSeconds: 86_400.01 }],
      }).success,
    ).toBe(false);
    expect(
      replaceWaypointsSchema.safeParse({
        expectedRouteVersion: 0,
        waypoints: [{ ...waypoint, latitude: '10.762622' }],
      }).success,
    ).toBe(false);
    const withoutLatitude: Partial<typeof waypoint> = { ...waypoint };
    const withoutLongitude: Partial<typeof waypoint> = { ...waypoint };
    Reflect.deleteProperty(withoutLatitude, 'latitude');
    Reflect.deleteProperty(withoutLongitude, 'longitude');
    expect(
      replaceWaypointsSchema.safeParse({
        expectedRouteVersion: 0,
        waypoints: [withoutLatitude],
      }).success,
    ).toBe(false);
    expect(
      replaceWaypointsSchema.safeParse({
        expectedRouteVersion: 0,
        waypoints: [withoutLongitude],
      }).success,
    ).toBe(false);
    expect(
      replaceWaypointsSchema.safeParse({
        expectedRouteVersion: 0,
        waypoints: [{ ...waypoint, latitude: Number.NaN }],
      }).success,
    ).toBe(false);
    expect(
      replaceWaypointsSchema.safeParse({
        expectedRouteVersion: 0,
        waypoints: [{ ...waypoint, longitude: Number.POSITIVE_INFINITY }],
      }).success,
    ).toBe(false);
    expect(
      replaceWaypointsSchema.safeParse({
        expectedRouteVersion: 0,
        waypoints: [{ ...waypoint, latitude: -90, longitude: 180 }],
      }).success,
    ).toBe(true);
    expect(
      replaceWaypointsSchema.safeParse({
        expectedRouteVersion: 0,
        waypoints: [{ ...waypoint, latitude: -90.001 }],
      }).success,
    ).toBe(false);
    expect(
      replaceWaypointsSchema.safeParse({
        expectedRouteVersion: 0,
        waypoints: [{ ...waypoint, longitude: 180.001 }],
      }).success,
    ).toBe(false);
    expect(
      replaceWaypointsSchema.safeParse({
        expectedRouteVersion: 0,
        waypoints: [{ ...waypoint, altitudeMeters: -0.001 }],
      }).success,
    ).toBe(false);
    expect(
      replaceWaypointsSchema.safeParse({
        expectedRouteVersion: 0,
        waypoints: [{ ...waypoint, speedMps: 0 }],
      }).success,
    ).toBe(false);
    expect(
      replaceWaypointsSchema.safeParse({
        expectedRouteVersion: 0,
        waypoints: [{ ...waypoint, hoverSeconds: -0.01 }],
      }).success,
    ).toBe(false);
  });
});
