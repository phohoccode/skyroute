export type EditableRoutePoint = Readonly<{
  clientId: string;
  latitude: number;
  longitude: number;
  type: 'HOME' | 'WAYPOINT';
}>;

export type GeoJsonLineString = Readonly<{
  type: 'Feature';
  geometry: Readonly<{
    type: 'LineString';
    coordinates: [number, number][];
  }>;
  properties: Record<string, never>;
}>;

export const routeSourceId = 'flight-plan-route';
export const routeLayerId = 'flight-plan-route-line';

function isValidCoordinate(point: EditableRoutePoint): boolean {
  return (
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude) &&
    point.latitude >= -90 &&
    point.latitude <= 90 &&
    point.longitude >= -180 &&
    point.longitude <= 180
  );
}

export function getRouteCoordinates(points: readonly EditableRoutePoint[]): [number, number][] {
  return points.filter(isValidCoordinate).map((point) => [point.longitude, point.latitude]);
}

export function getRouteLineGeoJson(points: readonly EditableRoutePoint[]): GeoJsonLineString {
  return {
    type: 'Feature',
    geometry: {
      type: 'LineString',
      coordinates: getRouteCoordinates(points),
    },
    properties: {},
  };
}

export function routeSignature(points: readonly EditableRoutePoint[]): string {
  return getRouteCoordinates(points)
    .map(([longitude, latitude]) => `${longitude},${latitude}`)
    .join('|');
}

export function getPointLabel(point: EditableRoutePoint, index: number): string {
  return point.type === 'HOME' ? 'Điểm xuất phát' : `Điểm hành trình ${index}`;
}
