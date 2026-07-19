import { describe, expect, it } from 'vitest';

import {
  WAYPOINT_AXIS_ORDER,
  WAYPOINT_GEOMETRY_FROM_WKT_SQL,
  WAYPOINT_SRID,
  fromWaypointPointWkt,
  toWaypointPointWkt,
} from '@api/modules/flight-plans/waypoint-location';

describe('waypoint location conversion', () => {
  it('keeps longitude before latitude for MySQL long-lat spatial input', () => {
    expect(toWaypointPointWkt({ latitude: 10.762622, longitude: 106.660172 })).toBe(
      'POINT(106.660172 10.762622)',
    );
    expect(WAYPOINT_AXIS_ORDER).toBe('long-lat');
    expect(WAYPOINT_SRID).toBe(4326);
    expect(WAYPOINT_GEOMETRY_FROM_WKT_SQL).toContain('axis-order=long-lat');
  });

  it.each([
    { latitude: -90.0001, longitude: 0 },
    { latitude: 0, longitude: 180.0001 },
    { latitude: Number.NaN, longitude: 0 },
  ])('rejects invalid geographic coordinates', (location) => {
    expect(() => toWaypointPointWkt(location)).toThrow(RangeError);
  });

  it('reads MySQL long-lat WKT back into named coordinates', () => {
    expect(fromWaypointPointWkt('POINT(106.660172 10.762622)')).toEqual({
      latitude: 10.762622,
      longitude: 106.660172,
    });
    expect(() => fromWaypointPointWkt('POINT(200 10)')).toThrow(RangeError);
  });
});
