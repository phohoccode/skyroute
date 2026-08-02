export type UserLocationErrorCode =
  | 'insecure-context'
  | 'map-unavailable'
  | 'permission-denied'
  | 'position-unavailable'
  | 'timeout'
  | 'unknown'
  | 'unsupported';

export type GeolocationPermissionState = PermissionState | 'unavailable' | 'unsupported';

export const USER_LOCATION_MESSAGES: Readonly<Record<UserLocationErrorCode, string>> = {
  'insecure-context':
    'Trình duyệt chỉ cho phép dùng vị trí trên kết nối bảo mật. Hãy chọn điểm xuất phát trên bản đồ hoặc nhập tọa độ.',
  'map-unavailable':
    'Đã lấy được vị trí nhưng bản đồ chưa sẵn sàng. Hãy đợi bản đồ tải xong rồi thử lại.',
  'permission-denied':
    'Trình duyệt chưa cho phép truy cập vị trí. Bạn có thể chọn điểm xuất phát trên bản đồ hoặc nhập tọa độ.',
  'position-unavailable':
    'Không thể xác định vị trí hiện tại. Hãy kiểm tra dịch vụ vị trí của thiết bị hoặc chọn điểm trên bản đồ.',
  timeout:
    'Quá trình xác định vị trí mất quá nhiều thời gian. Hãy thử lại hoặc chọn điểm xuất phát thủ công.',
  unknown: 'Không thể xác định vị trí hiện tại. Hãy thử lại sau.',
  unsupported:
    'Trình duyệt này không hỗ trợ xác định vị trí. Hãy chọn điểm xuất phát trên bản đồ hoặc nhập tọa độ.',
};

export function mapGeolocationError(error: Pick<GeolocationPositionError, 'code'>): Readonly<{
  code: UserLocationErrorCode;
  message: string;
}> {
  const code: UserLocationErrorCode =
    error.code === 1
      ? 'permission-denied'
      : error.code === 2
        ? 'position-unavailable'
        : error.code === 3
          ? 'timeout'
          : 'unknown';
  return { code, message: USER_LOCATION_MESSAGES[code] };
}

export async function readGeolocationPermissionState(): Promise<GeolocationPermissionState> {
  if (typeof navigator === 'undefined' || navigator.permissions === undefined) {
    return 'unsupported';
  }
  try {
    return (await navigator.permissions.query({ name: 'geolocation' })).state;
  } catch {
    return 'unavailable';
  }
}

export function getValidPositionCoordinates(
  position: Readonly<{
    coords: Pick<GeolocationCoordinates, 'accuracy' | 'latitude' | 'longitude'>;
  }>,
): [number, number] | null {
  const { accuracy, latitude, longitude } = position.coords;
  if (
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180 ||
    !Number.isFinite(accuracy) ||
    accuracy < 0
  ) {
    return null;
  }
  return [longitude, latitude];
}

export function reportGeolocationDiagnostic(
  event: 'error' | 'request' | 'success',
  details: Readonly<{
    browserMessage?: string;
    errorCode?: number;
    permissionState: GeolocationPermissionState;
    secureContext: boolean;
  }>,
): void {
  if (process.env.NODE_ENV !== 'development') return;
  console.info('[SKYROUTE_GEOLOCATION]', { event, ...details });
}
