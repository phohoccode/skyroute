import { describe, expect, it } from 'vitest';

import {
  RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL,
  getRestrictedZoneGeometryMetadata,
  normalizeRestrictedZoneGeoJson,
  toRestrictedZoneMultiPolygonWkt,
  type RestrictedZoneGeoJson,
} from '@api/modules/restricted-zones/restricted-zone-geometry';

const polygon: RestrictedZoneGeoJson = {
  type: 'Polygon',
  coordinates: [
    [
      [106.660172, 10.762622],
      [106.670172, 10.762622],
      [106.670172, 10.772622],
      [106.660172, 10.762622],
    ],
  ],
};

describe('restricted zone geometry conversion', () => {
  it('normalizes GeoJSON Polygon to a long-lat SRID 4326 MultiPolygon WKT', () => {
    expect(normalizeRestrictedZoneGeoJson(polygon)).toHaveLength(1);
    expect(toRestrictedZoneMultiPolygonWkt(polygon)).toBe(
      'MULTIPOLYGON(((106.660172 10.762622, 106.670172 10.762622, 106.670172 10.772622, 106.660172 10.762622)))',
    );
    expect(getRestrictedZoneGeometryMetadata()).toEqual({ axisOrder: 'long-lat', srid: 4326 });
    expect(RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL).toContain('axis-order=long-lat');
  });

  it('preserves MultiPolygon boundaries and holes', () => {
    const geometry: RestrictedZoneGeoJson = {
      type: 'MultiPolygon',
      coordinates: [
        [
          [
            [106.66, 10.76],
            [106.67, 10.76],
            [106.67, 10.77],
            [106.66, 10.76],
          ],
          [
            [106.662, 10.762],
            [106.664, 10.762],
            [106.664, 10.764],
            [106.662, 10.762],
          ],
        ],
        [
          [
            [106.68, 10.78],
            [106.69, 10.78],
            [106.69, 10.79],
            [106.68, 10.78],
          ],
        ],
      ],
    };

    const wkt = toRestrictedZoneMultiPolygonWkt(geometry);

    expect(wkt).toContain(')), ((');
    expect(wkt).toContain('(106.662 10.762');
  });

  it.each([
    {
      type: 'Polygon',
      coordinates: [
        [
          [106, 10],
          [107, 10],
          [107, 11],
          [106, 11],
        ],
      ],
    },
    {
      type: 'Polygon',
      coordinates: [
        [
          [106, 10],
          [107, 10],
          [106, 10],
        ],
      ],
    },
    {
      type: 'Polygon',
      coordinates: [
        [
          [181, 10],
          [107, 10],
          [107, 11],
          [181, 10],
        ],
      ],
    },
    {
      type: 'Polygon',
      coordinates: [
        [
          [106, Number.NaN],
          [107, 10],
          [107, 11],
          [106, Number.NaN],
        ],
      ],
    },
    { type: 'MultiPolygon', coordinates: [] },
    { type: 'Point', coordinates: [106, 10] },
  ])('rejects malformed or unsupported GeoJSON geometry', (geometry) => {
    expect(() =>
      toRestrictedZoneMultiPolygonWkt(geometry as unknown as RestrictedZoneGeoJson),
    ).toThrow(RangeError);
  });
});
