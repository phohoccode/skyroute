import { describe, expect, it } from 'vitest';

import {
  getPointLabel,
  getRouteCoordinates,
  getRouteLineGeoJson,
  routeSignature,
} from '@web/features/flight-plans/components/route-geojson';

const points = [
  { clientId: 'home', latitude: 16.0544, longitude: 108.2772, type: 'HOME' as const },
  { clientId: 'waypoint-1', latitude: 16.0678, longitude: 108.2208, type: 'WAYPOINT' as const },
];

describe('route GeoJSON helpers', () => {
  it('keeps route order and emits longitude, latitude coordinate pairs', () => {
    expect(getRouteCoordinates(points)).toEqual([
      [108.2772, 16.0544],
      [108.2208, 16.0678],
    ]);
    expect(getRouteLineGeoJson(points)).toEqual({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: [
          [108.2772, 16.0544],
          [108.2208, 16.0678],
        ],
      },
      properties: {},
    });
  });

  it('omits invalid coordinates and exposes stable labels and route signatures', () => {
    expect(
      getRouteCoordinates([
        ...points,
        { clientId: 'invalid', latitude: 100, longitude: 108, type: 'WAYPOINT' },
      ]),
    ).toEqual([
      [108.2772, 16.0544],
      [108.2208, 16.0678],
    ]);
    expect(getPointLabel(points[0], 0)).toBe('Điểm xuất phát');
    expect(getPointLabel(points[1], 1)).toBe('Điểm hành trình 1');
    expect(routeSignature(points)).toBe('108.2772,16.0544|108.2208,16.0678');
  });
});
