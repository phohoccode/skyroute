import { describe, expect, it } from 'vitest';

import { calculateTemplateRouteSummary } from '@api/modules/flight-plan-templates/template-route-summary';

describe('calculateTemplateRouteSummary', () => {
  it('materializes distance including return-to-home, duration and map bounds', () => {
    const summary = calculateTemplateRouteSummary([
      { hoverSeconds: 0, latitude: 10, longitude: 106, speedMps: 5 },
      { hoverSeconds: 10, latitude: 10.001, longitude: 106.002, speedMps: 10 },
      { hoverSeconds: 20, latitude: 10.003, longitude: 106.001, speedMps: 8 },
    ]);

    expect(summary.routeDistanceMeters).toBeGreaterThan(700);
    expect(summary.routeDurationSeconds).toBeGreaterThan(100);
    expect(summary.waypointCount).toBe(3);
    expect(summary.centroidLatitude).toBe(10.0015);
    expect(summary.centroidLongitude).toBe(106.001);
    expect(summary.routeBounds).toEqual({
      east: 106.002,
      north: 10.003,
      south: 10,
      west: 106,
    });
  });

  it('rejects incomplete routes and invalid speed', () => {
    expect(() =>
      calculateTemplateRouteSummary([
        { hoverSeconds: 0, latitude: 10, longitude: 106, speedMps: 5 },
      ]),
    ).toThrow('Template route must contain a home point and waypoint');
    expect(() =>
      calculateTemplateRouteSummary([
        { hoverSeconds: 0, latitude: 10, longitude: 106, speedMps: 5 },
        { hoverSeconds: 0, latitude: 10.1, longitude: 106.1, speedMps: 0 },
      ]),
    ).toThrow('Invalid template route speed');
  });
});
