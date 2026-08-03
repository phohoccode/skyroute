import type { RestrictedZoneGeometry } from '@web/features/admin/api/admin-api';
import type {
  EditableGeometry,
  EditablePolygon,
  EditableRing,
  LngLatCoordinate,
} from '@web/features/admin/components/geometry-editor/geometry.types';

export const RESTRICTED_ZONE_COORDINATE_PRECISION = 7;

function normalizeCoordinate(value: number): number {
  return Number(value.toFixed(RESTRICTED_ZONE_COORDINATE_PRECISION));
}

export function sameCoordinate(left: LngLatCoordinate, right: LngLatCoordinate): boolean {
  return left[0] === right[0] && left[1] === right[1];
}

export function openRing(ring: EditableRing): readonly LngLatCoordinate[] {
  if (ring.length > 1 && sameCoordinate(ring[0]!, ring.at(-1)!)) return ring.slice(0, -1);
  return ring;
}

export function closeRing(ring: readonly LngLatCoordinate[]): EditableRing {
  const open = openRing(ring);
  if (open.length === 0) return [];
  return [...open, open[0]!];
}

export function geometryToEditable(geometry: RestrictedZoneGeometry | null): EditableGeometry {
  if (geometry === null) return [];
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
}

export function editableToGeometry(geometry: EditableGeometry): RestrictedZoneGeometry | null {
  if (geometry.length === 0) return null;
  if (geometry.length === 1) return { type: 'Polygon', coordinates: geometry[0]! };
  return { type: 'MultiPolygon', coordinates: geometry };
}

export function geometryFingerprint(geometry: RestrictedZoneGeometry | null): string {
  return JSON.stringify(geometry);
}

export function polygonHasHoles(polygon: EditablePolygon | undefined): boolean {
  return (polygon?.length ?? 0) > 1;
}

export function replacePolygon(
  geometry: RestrictedZoneGeometry | null,
  polygonIndex: number,
  polygon: EditablePolygon,
): RestrictedZoneGeometry | null {
  const polygons = [...geometryToEditable(geometry)];
  if (polygonIndex < 0 || polygonIndex >= polygons.length) return geometry;
  polygons[polygonIndex] = polygon;
  return editableToGeometry(polygons);
}

export function moveVertex(
  geometry: RestrictedZoneGeometry | null,
  polygonIndex: number,
  vertexIndex: number,
  coordinate: LngLatCoordinate,
): RestrictedZoneGeometry | null {
  const polygons = geometryToEditable(geometry);
  const polygon = polygons[polygonIndex];
  const outer = polygon?.[0];
  if (!polygon || !outer || polygonHasHoles(polygon)) return geometry;
  const open = [...openRing(outer)];
  if (vertexIndex < 0 || vertexIndex >= open.length) return geometry;
  open[vertexIndex] = coordinate;
  return replacePolygon(geometry, polygonIndex, [closeRing(open)]);
}

export function insertVertex(
  geometry: RestrictedZoneGeometry | null,
  polygonIndex: number,
  edgeIndex: number,
  coordinate: LngLatCoordinate,
): RestrictedZoneGeometry | null {
  const polygons = geometryToEditable(geometry);
  const polygon = polygons[polygonIndex];
  const outer = polygon?.[0];
  if (!polygon || !outer || polygonHasHoles(polygon)) return geometry;
  const open = [...openRing(outer)];
  if (edgeIndex < 0 || edgeIndex >= open.length) return geometry;
  open.splice(edgeIndex + 1, 0, coordinate);
  return replacePolygon(geometry, polygonIndex, [closeRing(open)]);
}

export function midpointForEdge(ring: EditableRing, edgeIndex: number): LngLatCoordinate | null {
  const open = openRing(ring);
  const start = open[edgeIndex];
  const end = open[(edgeIndex + 1) % open.length];
  if (!start || !end) return null;
  return [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
}

function pointOnSegment(
  point: LngLatCoordinate,
  start: LngLatCoordinate,
  end: LngLatCoordinate,
): boolean {
  const cross =
    (point[1] - start[1]) * (end[0] - start[0]) - (point[0] - start[0]) * (end[1] - start[1]);
  if (Math.abs(cross) > Number.EPSILON * 100) return false;
  return (
    point[0] >= Math.min(start[0], end[0]) &&
    point[0] <= Math.max(start[0], end[0]) &&
    point[1] >= Math.min(start[1], end[1]) &&
    point[1] <= Math.max(start[1], end[1])
  );
}

function pointInRing(point: LngLatCoordinate, ring: EditableRing): boolean {
  const vertices = openRing(ring);
  if (vertices.length < 3) return false;
  let inside = false;
  for (let index = 0, previousIndex = vertices.length - 1; index < vertices.length; index += 1) {
    const current = vertices[index]!;
    const previous = vertices[previousIndex]!;
    if (pointOnSegment(point, previous, current)) return true;
    const crossesLatitude = current[1] > point[1] !== previous[1] > point[1];
    if (
      crossesLatitude &&
      point[0] <
        ((previous[0] - current[0]) * (point[1] - current[1])) / (previous[1] - current[1]) +
          current[0]
    ) {
      inside = !inside;
    }
    previousIndex = index;
  }
  return inside;
}

export function polygonContainsCoordinate(
  polygon: EditablePolygon,
  coordinate: LngLatCoordinate,
): boolean {
  const outer = polygon[0];
  if (!outer || !pointInRing(coordinate, outer)) return false;
  return !polygon.slice(1).some((hole) => pointInRing(coordinate, hole));
}

export function polygonIndexesAtCoordinate(
  geometry: RestrictedZoneGeometry | null,
  coordinate: LngLatCoordinate,
): readonly number[] {
  return geometryToEditable(geometry).flatMap((polygon, index) =>
    polygonContainsCoordinate(polygon, coordinate) ? [index] : [],
  );
}

export function translatePolygon(
  geometry: RestrictedZoneGeometry | null,
  polygonIndex: number,
  longitudeDelta: number,
  latitudeDelta: number,
): RestrictedZoneGeometry | null {
  if (!Number.isFinite(longitudeDelta) || !Number.isFinite(latitudeDelta)) return geometry;
  const polygon = geometryToEditable(geometry)[polygonIndex];
  if (!polygon) return geometry;
  const coordinates = polygon.flat();
  if (coordinates.length === 0) return geometry;
  const longitudes = coordinates.map(([longitude]) => longitude);
  const latitudes = coordinates.map(([, latitude]) => latitude);
  const boundedLongitudeDelta = Math.max(
    -180 - Math.min(...longitudes),
    Math.min(longitudeDelta, 180 - Math.max(...longitudes)),
  );
  const boundedLatitudeDelta = Math.max(
    -90 - Math.min(...latitudes),
    Math.min(latitudeDelta, 90 - Math.max(...latitudes)),
  );
  const translated = polygon.map((ring) =>
    ring.map(
      ([longitude, latitude]) =>
        [
          normalizeCoordinate(longitude + boundedLongitudeDelta),
          normalizeCoordinate(latitude + boundedLatitudeDelta),
        ] as LngLatCoordinate,
    ),
  );
  return replacePolygon(geometry, polygonIndex, translated);
}

export function deleteVertex(
  geometry: RestrictedZoneGeometry | null,
  polygonIndex: number,
  vertexIndex: number,
): RestrictedZoneGeometry | null {
  const polygons = geometryToEditable(geometry);
  const polygon = polygons[polygonIndex];
  const outer = polygon?.[0];
  if (!polygon || !outer || polygonHasHoles(polygon)) return geometry;
  const open = [...openRing(outer)];
  if (open.length <= 3 || vertexIndex < 0 || vertexIndex >= open.length) return geometry;
  open.splice(vertexIndex, 1);
  return replacePolygon(geometry, polygonIndex, [closeRing(open)]);
}

export function deletePolygon(
  geometry: RestrictedZoneGeometry | null,
  polygonIndex: number,
): RestrictedZoneGeometry | null {
  const polygons = geometryToEditable(geometry).filter((_, index) => index !== polygonIndex);
  return editableToGeometry(polygons);
}

export function allCoordinates(
  geometry: RestrictedZoneGeometry | null,
): readonly LngLatCoordinate[] {
  return geometryToEditable(geometry).flat(2);
}

function geometryFromRecord(value: unknown): RestrictedZoneGeometry | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (record.type === 'Feature') return geometryFromRecord(record.geometry);
  if (record.type === 'FeatureCollection') {
    const features = Array.isArray(record.features) ? record.features : [];
    if (features.length !== 1) {
      throw new Error('Trình chỉnh sửa chỉ nhận FeatureCollection có đúng một đối tượng.');
    }
    return geometryFromRecord(features[0]);
  }
  if (record.type !== 'Polygon' && record.type !== 'MultiPolygon') return null;
  return record as unknown as RestrictedZoneGeometry;
}

export function parseEditableGeoJson(value: unknown): RestrictedZoneGeometry {
  const geometry = geometryFromRecord(value);
  if (geometry === null) {
    throw new Error('Chỉ chấp nhận GeoJSON Polygon, MultiPolygon hoặc một Feature tương ứng.');
  }
  return geometry;
}
