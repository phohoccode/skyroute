import type { RestrictedZoneGeometry } from '@web/features/admin/api/admin-api';
import {
  geometryToEditable,
  openRing,
  sameCoordinate,
} from '@web/features/admin/components/geometry-editor/geometry-utils';
import type {
  EditableRing,
  GeometryValidationIssue,
  GeometryValidationResult,
  LngLatCoordinate,
} from '@web/features/admin/components/geometry-editor/geometry.types';

const epsilon = 1e-12;

function orientation(a: LngLatCoordinate, b: LngLatCoordinate, c: LngLatCoordinate): number {
  return (b[1] - a[1]) * (c[0] - b[0]) - (b[0] - a[0]) * (c[1] - b[1]);
}

function onSegment(a: LngLatCoordinate, b: LngLatCoordinate, c: LngLatCoordinate): boolean {
  return (
    b[0] <= Math.max(a[0], c[0]) &&
    b[0] >= Math.min(a[0], c[0]) &&
    b[1] <= Math.max(a[1], c[1]) &&
    b[1] >= Math.min(a[1], c[1])
  );
}

function segmentsIntersect(
  firstA: LngLatCoordinate,
  firstB: LngLatCoordinate,
  secondA: LngLatCoordinate,
  secondB: LngLatCoordinate,
): boolean {
  const first = orientation(firstA, firstB, secondA);
  const second = orientation(firstA, firstB, secondB);
  const third = orientation(secondA, secondB, firstA);
  const fourth = orientation(secondA, secondB, firstB);
  if (first > 0 !== second > 0 && third > 0 !== fourth > 0) return true;
  return (
    (Math.abs(first) < epsilon && onSegment(firstA, secondA, firstB)) ||
    (Math.abs(second) < epsilon && onSegment(firstA, secondB, firstB)) ||
    (Math.abs(third) < epsilon && onSegment(secondA, firstA, secondB)) ||
    (Math.abs(fourth) < epsilon && onSegment(secondA, firstB, secondB))
  );
}

function signedArea(ring: EditableRing): number {
  let area = 0;
  for (let index = 0; index < ring.length - 1; index += 1) {
    const current = ring[index]!;
    const next = ring[index + 1]!;
    area += current[0] * next[1] - next[0] * current[1];
  }
  return area / 2;
}

function pointInRing(point: LngLatCoordinate, ring: EditableRing): boolean {
  let inside = false;
  for (
    let current = 0, previous = ring.length - 2;
    current < ring.length - 1;
    previous = current++
  ) {
    const a = ring[current]!;
    const b = ring[previous]!;
    if (
      a[1] > point[1] !== b[1] > point[1] &&
      point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0]
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function findSelfIntersection(ring: EditableRing): readonly [number, number] | null {
  const segmentCount = ring.length - 1;
  for (let first = 0; first < segmentCount; first += 1) {
    for (let second = first + 1; second < segmentCount; second += 1) {
      if (Math.abs(first - second) <= 1 || (first === 0 && second === segmentCount - 1)) continue;
      if (segmentsIntersect(ring[first]!, ring[first + 1]!, ring[second]!, ring[second + 1]!)) {
        return [first, second];
      }
    }
  }
  return null;
}

function ringsIntersect(left: EditableRing, right: EditableRing): boolean {
  for (let first = 0; first < left.length - 1; first += 1) {
    for (let second = 0; second < right.length - 1; second += 1) {
      if (segmentsIntersect(left[first]!, left[first + 1]!, right[second]!, right[second + 1]!)) {
        return true;
      }
    }
  }
  return false;
}

export function validateRestrictedZoneGeometry(
  geometry: RestrictedZoneGeometry | null,
): GeometryValidationResult {
  const issues: GeometryValidationIssue[] = [];
  const polygons = geometryToEditable(geometry);
  if (polygons.length === 0) {
    return {
      valid: false,
      issues: [{ code: 'EMPTY_GEOMETRY', message: 'Hãy vẽ hoặc nhập ít nhất một đa giác.' }],
    };
  }
  polygons.forEach((polygon, polygonIndex) => {
    if (polygon.length === 0) {
      issues.push({
        code: 'INVALID_RING',
        message: 'Đa giác cần có đường biên ngoài.',
        polygonIndex,
      });
      return;
    }
    polygon.forEach((ring, ringIndex) => {
      const open = openRing(ring);
      if (ring.length < 4 || !sameCoordinate(ring[0]!, ring.at(-1)!)) {
        issues.push({
          code: 'INVALID_RING',
          message: 'Đường biên phải khép kín và có ít nhất 3 đỉnh.',
          polygonIndex,
          ringIndex,
        });
        return;
      }
      for (const [vertexIndex, coordinate] of ring.entries()) {
        if (
          coordinate.length !== 2 ||
          !Number.isFinite(coordinate[0]) ||
          !Number.isFinite(coordinate[1]) ||
          coordinate[0] < -180 ||
          coordinate[0] > 180 ||
          coordinate[1] < -90 ||
          coordinate[1] > 90
        ) {
          issues.push({
            code: 'INVALID_COORDINATE',
            message: 'Tọa độ phải là [kinh độ, vĩ độ] hợp lệ trong SRID 4326.',
            polygonIndex,
            ringIndex,
            vertexIndex,
          });
        }
      }
      const identities = open.map((coordinate) => coordinate.join(','));
      if (open.length < 3 || new Set(identities).size !== open.length) {
        issues.push({
          code: 'INVALID_RING',
          message: 'Mỗi đỉnh phải khác nhau và đa giác cần ít nhất 3 đỉnh.',
          polygonIndex,
          ringIndex,
        });
      }
      if (
        open.some((coordinate, index) =>
          sameCoordinate(coordinate, open[(index + 1) % open.length]!),
        )
      ) {
        issues.push({
          code: 'INVALID_RING',
          message: 'Hai đỉnh liên tiếp không được trùng nhau.',
          polygonIndex,
          ringIndex,
        });
      }
      if (Math.abs(signedArea(ring)) < epsilon) {
        issues.push({
          code: 'ZERO_AREA',
          message: 'Đa giác phải có diện tích lớn hơn 0.',
          polygonIndex,
          ringIndex,
        });
      }
      const crossing = findSelfIntersection(ring);
      if (crossing) {
        issues.push({
          code: 'SELF_INTERSECTION',
          message: `Đường biên tự giao nhau tại cạnh ${crossing[0] + 1} và ${crossing[1] + 1}.`,
          polygonIndex,
          ringIndex,
          segmentIndexes: crossing,
        });
      }
    });
    const outer = polygon[0];
    if (!outer) return;
    polygon.slice(1).forEach((hole, holeOffset) => {
      if (!hole[0] || !pointInRing(hole[0], outer) || ringsIntersect(outer, hole)) {
        issues.push({
          code: 'INVALID_HOLE',
          message: 'Vùng rỗng phải nằm hoàn toàn bên trong đường biên ngoài.',
          polygonIndex,
          ringIndex: holeOffset + 1,
        });
      }
    });
  });
  return { issues, valid: issues.length === 0 };
}
