import { describe, expect, it } from 'vitest';

import {
  RESTRICTED_ZONE_GEOMETRY_POLICY,
  RestrictedZoneGeometryValidator,
} from '../src/modules/restricted-zones/restricted-zone-geometry-validator.service';

const square = {
  type: 'Polygon',
  coordinates: [
    [
      [106.6, 10.7],
      [106.7, 10.7],
      [106.7, 10.8],
      [106.6, 10.8],
      [106.6, 10.7],
    ],
  ],
} as const;

describe('RestrictedZoneGeometryValidator', () => {
  const validator = new RestrictedZoneGeometryValidator();

  it('normalizes Polygon and MultiPolygon deterministically with a stable SHA-256 hash', () => {
    const first = validator.validate(square);
    const second = validator.validate(square);
    expect(first.valid).toBe(true);
    expect(first.normalizedGeometry?.type).toBe('MultiPolygon');
    expect(first.summary).toMatchObject({
      polygonCount: 1,
      ringCount: 1,
      srid: 4326,
      vertexCount: 5,
    });
    expect(first.summary?.geometryHash).toMatch(/^[a-f0-9]{64}$/);
    expect(second.summary?.geometryHash).toBe(first.summary?.geometryHash);

    const multi = validator.validate({ type: 'MultiPolygon', coordinates: [square.coordinates] });
    expect(multi.valid).toBe(true);
    expect(multi.summary?.geometryHash).toBe(first.summary?.geometryHash);
  });

  it.each([
    [
      'open ring',
      {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
        ],
      },
      'RING_INVALID',
    ],
    [
      'too few points',
      {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [0, 0],
          ],
        ],
      },
      'RING_INVALID',
    ],
    [
      'duplicate point',
      {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [1, 0],
            [0, 1],
            [0, 0],
          ],
        ],
      },
      'RING_INVALID',
    ],
    [
      'bow tie',
      {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 1],
            [0, 1],
            [1, 0],
            [0, 0],
          ],
        ],
      },
      'SELF_INTERSECTION',
    ],
    [
      'collinear',
      {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [2, 0],
            [0, 0],
          ],
        ],
      },
      'RING_INVALID',
    ],
    [
      'longitude',
      {
        type: 'Polygon',
        coordinates: [
          [
            [181, 0],
            [1, 0],
            [1, 1],
            [181, 0],
          ],
        ],
      },
      'COORDINATE_INVALID',
    ],
    [
      'probable swapped latitude',
      {
        type: 'Polygon',
        coordinates: [
          [
            [10, 106],
            [11, 10],
            [10, 11],
            [10, 106],
          ],
        ],
      },
      'COORDINATE_INVALID',
    ],
    [
      'infinite',
      {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [1, Number.POSITIVE_INFINITY],
            [0, 0],
          ],
        ],
      },
      'COORDINATE_INVALID',
    ],
  ])('rejects %s', (_name, geometry, code) => {
    const result = validator.validate(geometry);
    expect(result.valid).toBe(false);
    expect(result.errors.some((entry) => entry.code === code)).toBe(true);
  });

  it('rejects holes outside the outer ring and overlapping holes', () => {
    const outside = validator.validate({
      type: 'Polygon',
      coordinates: [
        square.coordinates[0],
        [
          [107, 11],
          [107.1, 11],
          [107.1, 11.1],
          [107, 11.1],
          [107, 11],
        ],
      ],
    });
    expect(outside.errors.some((entry) => entry.code === 'HOLE_INVALID')).toBe(true);

    const overlapping = validator.validate({
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [10, 0],
          [10, 10],
          [0, 10],
          [0, 0],
        ],
        [
          [2, 2],
          [4, 2],
          [4, 4],
          [2, 4],
          [2, 2],
        ],
        [
          [3, 3],
          [5, 3],
          [5, 5],
          [3, 5],
          [3, 3],
        ],
      ],
    });
    expect(overlapping.errors.some((entry) => entry.code === 'HOLE_INVALID')).toBe(true);
  });

  it('enforces versioned vertex and serialized-size limits before rendering', () => {
    const points = Array.from(
      { length: RESTRICTED_ZONE_GEOMETRY_POLICY.maxVertices + 1 },
      (_, index) => [index / 100000, index % 2] as const,
    );
    const result = validator.validate({ type: 'Polygon', coordinates: [[...points, points[0]]] });
    expect(result.errors.some((entry) => entry.code === 'GEOMETRY_TOO_COMPLEX')).toBe(true);
    const giant = validator.validate({
      type: 'Polygon',
      coordinates: [],
      padding: 'x'.repeat(RESTRICTED_ZONE_GEOMETRY_POLICY.maxSerializedBytes),
    });
    expect(giant.errors.some((entry) => entry.code === 'GEOMETRY_TOO_COMPLEX')).toBe(true);
  });
});
