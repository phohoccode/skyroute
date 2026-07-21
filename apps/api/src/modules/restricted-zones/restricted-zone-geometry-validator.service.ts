import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';

import type { GeoJsonLinearRing, GeoJsonPosition } from './restricted-zone-geometry';

export const RESTRICTED_ZONE_GEOMETRY_POLICY = Object.freeze({
  version: 'm12-v1',
  coordinatePrecision: 7,
  maxPolygons: 50,
  maxRings: 200,
  maxVertices: 10_000,
  maxSerializedBytes: 512 * 1024,
  maxNestingDepth: 6,
});

export type GeometryIssue = Readonly<{
  code:
    | 'COORDINATE_INVALID'
    | 'GEOMETRY_TOO_COMPLEX'
    | 'GEOMETRY_TYPE_INVALID'
    | 'HOLE_INVALID'
    | 'MULTIPOLYGON_OVERLAP'
    | 'RING_INVALID'
    | 'SELF_INTERSECTION';
  message: string;
  path: string;
}>;

export type RestrictedZoneGeometrySummary = Readonly<{
  areaSquareMeters: number;
  bbox: readonly [number, number, number, number];
  centroid: GeoJsonPosition;
  geometryHash: string;
  polygonCount: number;
  ringCount: number;
  srid: 4326;
  type: 'MultiPolygon';
  validatorVersion: string;
  vertexCount: number;
}>;

export type RestrictedZoneGeometryValidation = Readonly<{
  errors: readonly GeometryIssue[];
  normalizedGeometry: Readonly<{
    type: 'MultiPolygon';
    coordinates: readonly (readonly GeoJsonLinearRing[])[];
  }> | null;
  summary: RestrictedZoneGeometrySummary | null;
  valid: boolean;
  warnings: readonly GeometryIssue[];
}>;

type MutablePosition = [number, number];
type MutableRing = MutablePosition[];
type MutablePolygon = MutableRing[];

function issue(code: GeometryIssue['code'], message: string, path: string): GeometryIssue {
  return { code, message, path };
}

function nestingDepth(value: unknown, depth = 0): number {
  if (!Array.isArray(value)) return depth;
  let maximum = depth;
  for (const child of value as unknown[]) {
    maximum = Math.max(maximum, nestingDepth(child, depth + 1));
  }
  return maximum;
}

function same(left: readonly number[], right: readonly number[]): boolean {
  return left[0] === right[0] && left[1] === right[1];
}

function orientation(a: GeoJsonPosition, b: GeoJsonPosition, c: GeoJsonPosition): number {
  return (b[1] - a[1]) * (c[0] - b[0]) - (b[0] - a[0]) * (c[1] - b[1]);
}

function onSegment(a: GeoJsonPosition, b: GeoJsonPosition, c: GeoJsonPosition): boolean {
  return (
    b[0] <= Math.max(a[0], c[0]) &&
    b[0] >= Math.min(a[0], c[0]) &&
    b[1] <= Math.max(a[1], c[1]) &&
    b[1] >= Math.min(a[1], c[1])
  );
}

function segmentsIntersect(
  firstA: GeoJsonPosition,
  firstB: GeoJsonPosition,
  secondA: GeoJsonPosition,
  secondB: GeoJsonPosition,
): boolean {
  const o1 = orientation(firstA, firstB, secondA);
  const o2 = orientation(firstA, firstB, secondB);
  const o3 = orientation(secondA, secondB, firstA);
  const o4 = orientation(secondA, secondB, firstB);
  if (o1 > 0 !== o2 > 0 && o3 > 0 !== o4 > 0) return true;
  return (
    (o1 === 0 && onSegment(firstA, secondA, firstB)) ||
    (o2 === 0 && onSegment(firstA, secondB, firstB)) ||
    (o3 === 0 && onSegment(secondA, firstA, secondB)) ||
    (o4 === 0 && onSegment(secondA, firstB, secondB))
  );
}

function ringSelfIntersects(ring: GeoJsonLinearRing): boolean {
  const segmentCount = ring.length - 1;
  for (let first = 0; first < segmentCount; first += 1) {
    for (let second = first + 1; second < segmentCount; second += 1) {
      if (Math.abs(first - second) <= 1 || (first === 0 && second === segmentCount - 1)) continue;
      if (segmentsIntersect(ring[first], ring[first + 1], ring[second], ring[second + 1])) {
        return true;
      }
    }
  }
  return false;
}

function ringsIntersect(left: GeoJsonLinearRing, right: GeoJsonLinearRing): boolean {
  for (let a = 0; a < left.length - 1; a += 1) {
    for (let b = 0; b < right.length - 1; b += 1) {
      if (segmentsIntersect(left[a], left[a + 1], right[b], right[b + 1])) return true;
    }
  }
  return false;
}

function signedArea(ring: GeoJsonLinearRing): number {
  let sum = 0;
  for (let index = 0; index < ring.length - 1; index += 1) {
    const current = ring[index];
    const next = ring[index + 1];
    sum += current[0] * next[1] - next[0] * current[1];
  }
  return sum / 2;
}

function pointInRing(point: GeoJsonPosition, ring: GeoJsonLinearRing): boolean {
  let inside = false;
  for (
    let current = 0, previous = ring.length - 2;
    current < ring.length - 1;
    previous = current++
  ) {
    const a = ring[current];
    const b = ring[previous];
    if (
      a[1] > point[1] !== b[1] > point[1] &&
      point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0]
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function normalizeOrientation(ring: MutableRing, clockwise: boolean): MutableRing {
  const isClockwise = signedArea(ring) < 0;
  if (isClockwise === clockwise) return ring;
  const open = ring.slice(0, -1).reverse();
  return [...open, [...open[0]] as MutablePosition];
}

function sphericalAreaSquareMeters(ring: GeoJsonLinearRing): number {
  const metersPerDegree = 111_319.49079327358;
  const meanLatitude =
    ring.slice(0, -1).reduce((sum, point) => sum + point[1], 0) / (ring.length - 1);
  return (
    Math.abs(signedArea(ring)) * metersPerDegree ** 2 * Math.cos((meanLatitude * Math.PI) / 180)
  );
}

function bboxOverlaps(left: readonly number[], right: readonly number[]): boolean {
  return !(left[2] < right[0] || right[2] < left[0] || left[3] < right[1] || right[3] < left[1]);
}

function polygonBbox(
  polygon: readonly GeoJsonLinearRing[],
): readonly [number, number, number, number] {
  const points = polygon.flat();
  return [
    Math.min(...points.map((point) => point[0])),
    Math.min(...points.map((point) => point[1])),
    Math.max(...points.map((point) => point[0])),
    Math.max(...points.map((point) => point[1])),
  ];
}

@Injectable()
export class RestrictedZoneGeometryValidator {
  public validate(value: unknown): RestrictedZoneGeometryValidation {
    const errors: GeometryIssue[] = [];
    const warnings: GeometryIssue[] = [];
    if (nestingDepth(value) > RESTRICTED_ZONE_GEOMETRY_POLICY.maxNestingDepth) {
      errors.push(issue('GEOMETRY_TOO_COMPLEX', 'Coordinate nesting is too deep.', 'geometry'));
      return { errors, normalizedGeometry: null, summary: null, valid: false, warnings };
    }
    let bytes = 0;
    try {
      bytes = Buffer.byteLength(JSON.stringify(value), 'utf8');
    } catch {
      errors.push(issue('GEOMETRY_TYPE_INVALID', 'Geometry must be valid JSON.', 'geometry'));
      return { errors, normalizedGeometry: null, summary: null, valid: false, warnings };
    }
    if (bytes > RESTRICTED_ZONE_GEOMETRY_POLICY.maxSerializedBytes) {
      errors.push(
        issue('GEOMETRY_TOO_COMPLEX', 'Geometry exceeds the serialized size limit.', 'geometry'),
      );
      return { errors, normalizedGeometry: null, summary: null, valid: false, warnings };
    }
    const record =
      typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
    if (record === null || (record.type !== 'Polygon' && record.type !== 'MultiPolygon')) {
      errors.push(
        issue(
          'GEOMETRY_TYPE_INVALID',
          'Only Polygon and MultiPolygon are supported.',
          'geometry.type',
        ),
      );
      return { errors, normalizedGeometry: null, summary: null, valid: false, warnings };
    }
    const sourcePolygons = record.type === 'Polygon' ? [record.coordinates] : record.coordinates;
    if (!Array.isArray(sourcePolygons) || sourcePolygons.length === 0) {
      errors.push(
        issue(
          'RING_INVALID',
          'Geometry must contain at least one polygon.',
          'geometry.coordinates',
        ),
      );
      return { errors, normalizedGeometry: null, summary: null, valid: false, warnings };
    }
    if (sourcePolygons.length > RESTRICTED_ZONE_GEOMETRY_POLICY.maxPolygons) {
      errors.push(
        issue(
          'GEOMETRY_TOO_COMPLEX',
          'Geometry contains too many polygons.',
          'geometry.coordinates',
        ),
      );
    }
    const polygons: MutablePolygon[] = [];
    let vertexCount = 0;
    let ringCount = 0;
    sourcePolygons.forEach((polygonValue, polygonIndex) => {
      if (!Array.isArray(polygonValue) || polygonValue.length === 0) {
        errors.push(
          issue(
            'RING_INVALID',
            'Each polygon requires an outer ring.',
            `geometry.coordinates.${polygonIndex}`,
          ),
        );
        return;
      }
      const polygon: MutablePolygon = [];
      polygonValue.forEach((ringValue, ringIndex) => {
        const path = `geometry.coordinates.${polygonIndex}.${ringIndex}`;
        ringCount += 1;
        if (!Array.isArray(ringValue) || ringValue.length < 4) {
          errors.push(
            issue('RING_INVALID', 'A ring needs at least four positions including closure.', path),
          );
          return;
        }
        const ring: MutableRing = [];
        for (const [positionIndex, position] of ringValue.entries()) {
          if (
            !Array.isArray(position) ||
            position.length !== 2 ||
            typeof position[0] !== 'number' ||
            typeof position[1] !== 'number' ||
            !Number.isFinite(position[0]) ||
            !Number.isFinite(position[1]) ||
            position[0] < -180 ||
            position[0] > 180 ||
            position[1] < -90 ||
            position[1] > 90
          ) {
            errors.push(
              issue(
                'COORDINATE_INVALID',
                'Coordinates must be finite [longitude, latitude] values in SRID 4326 ranges.',
                `${path}.${positionIndex}`,
              ),
            );
            continue;
          }
          ring.push([
            Number(position[0].toFixed(RESTRICTED_ZONE_GEOMETRY_POLICY.coordinatePrecision)),
            Number(position[1].toFixed(RESTRICTED_ZONE_GEOMETRY_POLICY.coordinatePrecision)),
          ]);
        }
        vertexCount += ring.length;
        if (vertexCount > RESTRICTED_ZONE_GEOMETRY_POLICY.maxVertices) {
          errors.push(
            issue(
              'GEOMETRY_TOO_COMPLEX',
              'Geometry exceeds the vertex limit.',
              'geometry.coordinates',
            ),
          );
          return;
        }
        if (ring.length < 4) return;
        if (!same(ring[0], ring.at(-1)!)) {
          errors.push(issue('RING_INVALID', 'Linear rings must be explicitly closed.', path));
          return;
        }
        const identities = ring.slice(0, -1).map((position) => position.join(','));
        if (new Set(identities).size !== identities.length || new Set(identities).size < 3) {
          errors.push(
            issue(
              'RING_INVALID',
              'Ring vertices must be distinct and define at least three points.',
              path,
            ),
          );
          return;
        }
        if (ringSelfIntersects(ring)) {
          errors.push(issue('SELF_INTERSECTION', 'A ring cannot intersect itself.', path));
          return;
        }
        if (Math.abs(signedArea(ring)) < 1e-12) {
          errors.push(issue('RING_INVALID', 'Ring area must be greater than zero.', path));
          return;
        }
        polygon.push(normalizeOrientation(ring, ringIndex > 0));
      });
      if (polygon.length > 0) {
        const outer = polygon[0];
        for (let holeIndex = 1; holeIndex < polygon.length; holeIndex += 1) {
          const hole = polygon[holeIndex];
          if (!pointInRing(hole[0], outer) || ringsIntersect(outer, hole)) {
            errors.push(
              issue(
                'HOLE_INVALID',
                'Holes must be contained by and not intersect the outer ring.',
                `geometry.coordinates.${polygonIndex}.${holeIndex}`,
              ),
            );
          }
          for (let previous = 1; previous < holeIndex; previous += 1) {
            const other = polygon[previous];
            if (
              ringsIntersect(other, hole) ||
              pointInRing(hole[0], other) ||
              pointInRing(other[0], hole)
            ) {
              errors.push(
                issue(
                  'HOLE_INVALID',
                  'Polygon holes cannot overlap.',
                  `geometry.coordinates.${polygonIndex}.${holeIndex}`,
                ),
              );
            }
          }
        }
        polygons.push(polygon);
      }
    });
    if (
      ringCount > RESTRICTED_ZONE_GEOMETRY_POLICY.maxRings ||
      vertexCount > RESTRICTED_ZONE_GEOMETRY_POLICY.maxVertices
    ) {
      errors.push(
        issue(
          'GEOMETRY_TOO_COMPLEX',
          'Geometry exceeds ring or vertex limits.',
          'geometry.coordinates',
        ),
      );
    }
    for (let current = 0; current < polygons.length; current += 1) {
      for (let other = current + 1; other < polygons.length; other += 1) {
        if (bboxOverlaps(polygonBbox(polygons[current]), polygonBbox(polygons[other]))) {
          warnings.push(
            issue(
              'MULTIPOLYGON_OVERLAP',
              'Polygon envelopes overlap; MySQL validation will confirm topology.',
              `geometry.coordinates.${other}`,
            ),
          );
        }
      }
    }
    if (errors.length > 0 || polygons.length === 0) {
      return { errors, normalizedGeometry: null, summary: null, valid: false, warnings };
    }
    const normalizedGeometry = { type: 'MultiPolygon' as const, coordinates: polygons };
    const serialized = JSON.stringify(normalizedGeometry);
    const geometryHash = createHash('sha256').update(serialized).digest('hex');
    const allPoints = polygons.flat(2);
    const bbox: readonly [number, number, number, number] = [
      Math.min(...allPoints.map((point) => point[0])),
      Math.min(...allPoints.map((point) => point[1])),
      Math.max(...allPoints.map((point) => point[0])),
      Math.max(...allPoints.map((point) => point[1])),
    ];
    let areaSquareMeters = 0;
    for (const polygon of polygons) {
      areaSquareMeters += sphericalAreaSquareMeters(polygon[0]);
      for (const hole of polygon.slice(1)) areaSquareMeters -= sphericalAreaSquareMeters(hole);
    }
    const centroid: GeoJsonPosition = [
      Number(((bbox[0] + bbox[2]) / 2).toFixed(7)),
      Number(((bbox[1] + bbox[3]) / 2).toFixed(7)),
    ];
    const summary: RestrictedZoneGeometrySummary = {
      areaSquareMeters: Number(Math.max(0, areaSquareMeters).toFixed(2)),
      bbox,
      centroid,
      geometryHash,
      polygonCount: polygons.length,
      ringCount,
      srid: 4326,
      type: 'MultiPolygon',
      validatorVersion: RESTRICTED_ZONE_GEOMETRY_POLICY.version,
      vertexCount,
    };
    return { errors, normalizedGeometry, summary, valid: true, warnings };
  }
}
