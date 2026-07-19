import { describe, expect, it } from 'vitest';

import {
  ROUTE_GEOMETRY_FROM_WKT_SQL,
  getRouteGeometryMetadata,
  toRouteLineStringWkt,
} from '@api/modules/flight-plans/route-geometry';

describe('route geometry conversion', () => {
  it('creates a SRID 4326 LINESTRING using longitude before latitude', () => {
    expect(
      toRouteLineStringWkt([
        { latitude: 10.762622, longitude: 106.660172 },
        { latitude: 10.772622, longitude: 106.670172 },
      ]),
    ).toBe('LINESTRING(106.660172 10.762622, 106.670172 10.772622)');
    expect(getRouteGeometryMetadata()).toEqual({ axisOrder: 'long-lat', srid: 4326 });
    expect(ROUTE_GEOMETRY_FROM_WKT_SQL).toContain('axis-order=long-lat');
  });

  it('keeps every ordered outbound waypoint and never appends a return-to-home leg', () => {
    const geometry = toRouteLineStringWkt([
      { latitude: 10.762622, longitude: 106.660172 },
      { latitude: 10.772622, longitude: 106.670172 },
      { latitude: 10.782622, longitude: 106.680172 },
    ]);

    expect(geometry).toBe(
      'LINESTRING(106.660172 10.762622, 106.670172 10.772622, 106.680172 10.782622)',
    );
    expect(geometry.match(/106\.660172 10\.762622/g)).toHaveLength(1);
  });

  it('does not create a route geometry without two valid coordinates', () => {
    expect(() => toRouteLineStringWkt([{ latitude: 10, longitude: 106 }])).toThrow(RangeError);
    expect(() =>
      toRouteLineStringWkt([
        { latitude: 10, longitude: 106 },
        { latitude: 91, longitude: 106 },
      ]),
    ).toThrow(RangeError);
  });
});
