export const ROUTE_COORDINATE_LIMITS = {
  latitude: { maximum: 90, minimum: -90 },
  longitude: { maximum: 180, minimum: -180 },
} as const;

export type RouteCoordinate = Readonly<{
  latitude: number;
  longitude: number;
}>;

export type CoordinateAxis = keyof typeof ROUTE_COORDINATE_LIMITS;

export type CoordinateParseResult =
  Readonly<{ value: number; valid: true }> | Readonly<{ message: string; valid: false }>;

export function isValidRouteCoordinate(value: RouteCoordinate): boolean {
  return (
    Number.isFinite(value.latitude) &&
    Number.isFinite(value.longitude) &&
    value.latitude >= ROUTE_COORDINATE_LIMITS.latitude.minimum &&
    value.latitude <= ROUTE_COORDINATE_LIMITS.latitude.maximum &&
    value.longitude >= ROUTE_COORDINATE_LIMITS.longitude.minimum &&
    value.longitude <= ROUTE_COORDINATE_LIMITS.longitude.maximum
  );
}

export function parseRouteCoordinate(value: string, axis: CoordinateAxis): CoordinateParseResult {
  const label = axis === 'latitude' ? 'vĩ độ' : 'kinh độ';
  const trimmed = value.trim();
  if (trimmed.length === 0) return { message: `Nhập ${label}.`, valid: false };

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return { message: `Nhập ${label} hợp lệ.`, valid: false };

  const limit = ROUTE_COORDINATE_LIMITS[axis];
  if (parsed < limit.minimum || parsed > limit.maximum) {
    return {
      message: `${axis === 'latitude' ? 'Vĩ độ' : 'Kinh độ'} phải từ ${limit.minimum} đến ${limit.maximum}.`,
      valid: false,
    };
  }

  return { value: parsed, valid: true };
}
