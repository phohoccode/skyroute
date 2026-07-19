import { describe, expect, it } from 'vitest';

import type { WaypointResponse } from '@api/modules/flight-plans/dto/flight-plan.response';
import { WaypointType } from '@api/modules/flight-plans/entities/flight-plan.enums';
import {
  geodesicDistanceMeters,
  RouteCalculationService,
} from '@api/modules/flight-plans/route-calculation.service';
import {
  InvalidSegmentSpeedException,
  RouteIncompleteException,
} from '@api/modules/flight-plans/flight-plan.exceptions';

function waypoint(
  order: number,
  latitude: number,
  longitude: number,
  type: WaypointType,
  overrides: Partial<WaypointResponse> = {},
): WaypointResponse {
  return {
    altitudeMeters: '30.000',
    hoverSeconds: '0.00',
    id: String(order + 1),
    latitude,
    longitude,
    order,
    speedMps: '10.000',
    type,
    ...overrides,
  };
}

const service = new RouteCalculationService();

describe('RouteCalculationService', () => {
  it.each([
    {
      expectedMeters: 111_195,
      from: { latitude: 0, longitude: 0 },
      precision: -2,
      to: { latitude: 0, longitude: 1 },
    },
    {
      expectedMeters: 22_239,
      from: { latitude: 0, longitude: 179.9 },
      precision: -1,
      to: { latitude: 0, longitude: -179.9 },
    },
    {
      expectedMeters: 0,
      from: { latitude: 10.762622, longitude: 106.660172 },
      precision: 12,
      to: { latitude: 10.762622, longitude: 106.660172 },
    },
  ])(
    'calculates geodesic metres without planar-degree or precision loss',
    ({ expectedMeters, from, precision, to }) => {
      expect(geodesicDistanceMeters(from, to)).toBeCloseTo(expectedMeters, precision);
      expect(geodesicDistanceMeters(from, to)).toBeGreaterThanOrEqual(0);
    },
  );

  it('supports near-pole distances without NaN or Infinity', () => {
    const distance = geodesicDistanceMeters(
      { latitude: 89.9, longitude: 0 },
      { latitude: 89.9, longitude: 90 },
    );

    expect(distance).toBeGreaterThan(0);
    expect(Number.isFinite(distance)).toBe(true);
  });

  it('calculates outbound, hover, and return values with destination waypoint segment speeds', () => {
    const result = service.calculate({
      maximumSpeedMps: 20,
      routeVersion: 4,
      waypoints: [
        waypoint(0, 0, 0, WaypointType.HOME, { speedMps: '5.000' }),
        waypoint(1, 0, 0.01, WaypointType.WAYPOINT, { hoverSeconds: '5.00', speedMps: '10.000' }),
        waypoint(2, 0, 0.02, WaypointType.WAYPOINT, { hoverSeconds: '3.00', speedMps: '8.000' }),
      ],
    });

    const [first, second, returnHome] = result.segments;
    expect(result.calculationVersion).toBe('mvp-v1');
    expect(result.routeVersion).toBe(4);
    expect(first).toMatchObject({
      speedMps: 10,
      speedSource: 'DESTINATION_WAYPOINT',
      type: 'OUTBOUND',
    });
    expect(second).toMatchObject({
      speedMps: 8,
      speedSource: 'DESTINATION_WAYPOINT',
      type: 'OUTBOUND',
    });
    expect(returnHome).toMatchObject({
      speedMps: 8,
      speedSource: 'LAST_WAYPOINT',
      type: 'RETURN_HOME',
    });
    expect(result.kpis.totalHoverSeconds).toBe(8);
    expect(result.kpis.totalTravelSeconds).toBeCloseTo(
      result.kpis.outboundTravelSeconds + result.kpis.returnTravelSeconds,
    );
    expect(result.kpis.totalMissionSeconds).toBeCloseTo(
      result.kpis.totalTravelSeconds + result.kpis.totalHoverSeconds,
    );
    expect(result.kpis.reserveTimeSeconds).toBeNull();
    expect(result.timeline[0]).toMatchObject({
      eventType: 'MISSION_START',
      cumulativeDistanceMeters: 0,
    });
    expect(result.timeline.at(-1)).toMatchObject({ eventType: 'RETURN_HOME' });
    expect(result.timeline.map((event) => event.eventType)).toEqual([
      'MISSION_START',
      'WAYPOINT_ARRIVAL',
      'WAYPOINT_DEPARTURE',
      'WAYPOINT_ARRIVAL',
      'WAYPOINT_DEPARTURE',
      'RETURN_HOME',
    ]);
    expect(result.segments.at(-1)?.cumulativeDistanceMeters).toBeCloseTo(
      result.kpis.totalDistanceMeters,
    );
    expect(result.segments.at(-1)?.cumulativeElapsedSeconds).toBeCloseTo(
      result.kpis.totalMissionSeconds,
    );
  });

  it('permits a zero-length route leg as a diagnostic and keeps all KPI values finite', () => {
    const result = service.calculate({
      maximumSpeedMps: 20,
      routeVersion: 1,
      waypoints: [
        waypoint(0, 10, 106, WaypointType.HOME),
        waypoint(1, 10, 106, WaypointType.WAYPOINT),
      ],
    });

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'ZERO_LENGTH_SEGMENT' })]),
    );
    expect(
      Object.values(result.kpis)
        .filter((value) => typeof value === 'number')
        .every(Number.isFinite),
    ).toBe(true);
  });

  it('detects only non-adjacent outbound self-intersections as diagnostics', () => {
    const result = service.calculate({
      maximumSpeedMps: 20,
      routeVersion: 1,
      waypoints: [
        waypoint(0, 0, 0, WaypointType.HOME),
        waypoint(1, 1, 1, WaypointType.WAYPOINT),
        waypoint(2, 1, 0, WaypointType.WAYPOINT),
        waypoint(3, 0, 1, WaypointType.WAYPOINT),
      ],
    });

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'SELF_INTERSECTION', segmentIndices: [0, 2] }),
      ]),
    );
  });

  it('does not report adjacent segments or the return leg as outbound self-intersections', () => {
    const adjacentOnly = service.calculate({
      maximumSpeedMps: 20,
      routeVersion: 1,
      waypoints: [
        waypoint(0, 0, 0, WaypointType.HOME),
        waypoint(1, 0, 1, WaypointType.WAYPOINT),
        waypoint(2, 1, 1, WaypointType.WAYPOINT),
      ],
    });
    const returnLegCrossing = service.calculate({
      maximumSpeedMps: 20,
      routeVersion: 1,
      waypoints: [
        waypoint(0, 0, 0, WaypointType.HOME),
        waypoint(1, 2, 0, WaypointType.WAYPOINT),
        waypoint(2, -2, 2, WaypointType.WAYPOINT),
        waypoint(3, 0, 2, WaypointType.WAYPOINT),
      ],
    });

    expect(adjacentOnly.diagnostics).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'SELF_INTERSECTION' })]),
    );
    expect(returnLegCrossing.diagnostics).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'SELF_INTERSECTION' })]),
    );
  });

  it('reports overlapping non-adjacent outbound segments as a diagnostic only', () => {
    const result = service.calculate({
      maximumSpeedMps: 20,
      routeVersion: 1,
      waypoints: [
        waypoint(0, 0, 0, WaypointType.HOME),
        waypoint(1, 0, 2, WaypointType.WAYPOINT),
        waypoint(2, 0, 1, WaypointType.WAYPOINT),
        waypoint(3, 0, 3, WaypointType.WAYPOINT),
      ],
    });

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'SELF_INTERSECTION' })]),
    );
    expect(result).not.toHaveProperty('riskFindings');
  });

  it('rejects incomplete routes and zero or over-limit speeds without NaN or Infinity', () => {
    expect(() =>
      service.calculate({
        maximumSpeedMps: 20,
        routeVersion: 1,
        waypoints: [waypoint(0, 0, 0, WaypointType.HOME)],
      }),
    ).toThrow(RouteIncompleteException);
    expect(() =>
      service.calculate({
        maximumSpeedMps: 20,
        routeVersion: 1,
        waypoints: [
          waypoint(0, 0, 0, WaypointType.HOME),
          waypoint(1, 0, 1, WaypointType.WAYPOINT, { speedMps: '0.000' }),
        ],
      }),
    ).toThrow(InvalidSegmentSpeedException);
    expect(() =>
      service.calculate({
        maximumSpeedMps: 20,
        routeVersion: 1,
        waypoints: [
          waypoint(0, 0, 0, WaypointType.HOME),
          waypoint(1, 0, 1, WaypointType.WAYPOINT, { speedMps: 'not-a-number' }),
        ],
      }),
    ).toThrow(InvalidSegmentSpeedException);
    expect(() =>
      service.calculate({
        maximumSpeedMps: 5,
        routeVersion: 1,
        waypoints: [
          waypoint(0, 0, 0, WaypointType.HOME),
          waypoint(1, 0, 1, WaypointType.WAYPOINT, { speedMps: '6.000' }),
        ],
      }),
    ).toThrow(InvalidSegmentSpeedException);
  });
});
