import { describe, expect, it } from 'vitest';

import {
  toRestrictedZoneMultiPolygonGeoJson,
  toRestrictedZoneRepresentativeLocation,
} from '@api/modules/restricted-zones/restricted-zone-geojson';

describe('restricted-zone GeoJSON output', () => {
  it('preserves longitude-latitude coordinates, holes, and multipolygons from MySQL GeoJSON', () => {
    const geometry = toRestrictedZoneMultiPolygonGeoJson(
      JSON.stringify({
        coordinates: [
          [
            [
              [106, 10],
              [107, 10],
              [107, 11],
              [106, 10],
            ],
            [
              [106.2, 10.2],
              [106.3, 10.2],
              [106.2, 10.3],
              [106.2, 10.2],
            ],
          ],
          [
            [
              [108, 12],
              [109, 12],
              [109, 13],
              [108, 12],
            ],
          ],
        ],
        type: 'MultiPolygon',
      }),
    );

    expect(geometry.type).toBe('MultiPolygon');
    expect(geometry.coordinates).toHaveLength(2);
    expect(geometry.coordinates[0]).toHaveLength(2);
    expect(geometry.coordinates[0]?.[1]?.[0]).toEqual([106.2, 10.2]);
  });

  it('rejects non-multipolygon, malformed, and out-of-range geometry rather than exposing it', () => {
    expect(() => toRestrictedZoneMultiPolygonGeoJson({ type: 'Polygon', coordinates: [] })).toThrow(
      'unavailable',
    );
    expect(() => toRestrictedZoneMultiPolygonGeoJson('{invalid json')).toThrow('unavailable');
    expect(() =>
      toRestrictedZoneMultiPolygonGeoJson({
        coordinates: [
          [
            [
              [200, 10],
              [107, 10],
              [107, 11],
              [200, 10],
            ],
          ],
        ],
        type: 'MultiPolygon',
      }),
    ).toThrow('unavailable');
  });

  it('returns a safe representative point and rejects any other MySQL geometry output', () => {
    expect(
      toRestrictedZoneRepresentativeLocation('{"type":"Point","coordinates":[106.7,10.8]}'),
    ).toEqual({ latitude: 10.8, longitude: 106.7 });
    expect(toRestrictedZoneRepresentativeLocation(null)).toBeNull();
    expect(() =>
      toRestrictedZoneRepresentativeLocation('{"type":"LineString","coordinates":[]}'),
    ).toThrow('unavailable');
  });
});
