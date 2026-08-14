import { ApiClientError } from '@web/features/auth/api/api-client';

export const DRONE_SPECIFICATION_UNAVAILABLE_MESSAGE =
  'Drone đã chọn không còn thông số kỹ thuật đang hoạt động. Hãy cập nhật drone hoặc chọn drone khác.';

export type FlightPlanAction = 'archive' | 'calculate' | 'clone' | 'load' | 'save';

export function isRouteVersionConflict(error: unknown): boolean {
  return error instanceof ApiClientError && error.options.code === 'ROUTE_VERSION_CONFLICT';
}

export function getFlightPlanErrorMessage(error: unknown, action: FlightPlanAction): string {
  if (error instanceof ApiClientError) {
    switch (error.options.code) {
      case 'AUTHENTICATION_REQUIRED':
      case 'INVALID_ACCESS_TOKEN':
        return 'Phiên đã hết hạn. Hãy đăng nhập lại để tiếp tục.';
      case 'FLIGHT_PLAN_ARCHIVED':
        return 'Kế hoạch bay đã được lưu trữ và không thể thay đổi.';
      case 'FLIGHT_PLAN_NOT_FOUND':
        return 'Kế hoạch bay không còn khả dụng.';
      case 'ROUTE_VERSION_CONFLICT':
        return 'Kế hoạch bay đã được thay đổi ở nơi khác. Hãy tải phiên bản mới nhất trước khi lưu.';
      case 'ROUTE_INCOMPLETE':
        return 'Hãy lưu điểm xuất phát và ít nhất một điểm hành trình trước khi tính lộ trình.';
      case 'ROUTE_GEOMETRY_INVALID':
        return 'Hình học lộ trình đã lưu không hợp lệ. Hãy kiểm tra và lưu lại lộ trình.';
      case 'INVALID_SEGMENT_SPEED':
        return 'Tốc độ tại một điểm hành trình không hợp lệ. Hãy kiểm tra tốc độ và lưu lại lộ trình.';
      case 'USER_DRONE_UNAVAILABLE':
        return 'Drone đã chọn không còn khả dụng. Hãy chọn drone đang hoạt động khác.';
      case 'BATTERY_UNAVAILABLE':
        return 'Pin đã chọn không còn khả dụng. Hãy chọn pin đang hoạt động khác.';
      case 'BATTERY_DRONE_MISMATCH':
        return 'Hãy chọn pin được gán cho drone đã chọn.';
      case 'HOME_POINT_REQUIRED':
      case 'INVALID_HOME_POINT':
        return 'Hãy đặt đúng một điểm xuất phát ở đầu lộ trình.';
      case 'WAYPOINT_REQUIRED':
        return 'Hãy thêm ít nhất một điểm hành trình sau điểm xuất phát.';
      case 'WAYPOINT_SPEED_EXCEEDS_DRONE_LIMIT':
        return 'Tốc độ tại một hoặc nhiều điểm hành trình vượt giới hạn drone đã chọn.';
      case 'DRONE_SPECIFICATION_UNAVAILABLE':
        return DRONE_SPECIFICATION_UNAVAILABLE_MESSAGE;
      case 'API_NOT_CONFIGURED':
        return 'SkyRoute chưa được cấu hình đầy đủ. Hãy liên hệ quản trị viên.';
      default:
        if (error.options.status === 0) {
          return 'Không có kết nối mạng. Hãy kiểm tra kết nối rồi thử lại.';
        }
        if (error.options.status >= 500) {
          return 'Dịch vụ tạm thời không khả dụng. Hãy thử lại sau ít phút.';
        }
    }
  }

  const actionLabel: Record<FlightPlanAction, string> = {
    archive: 'lưu trữ kế hoạch bay',
    calculate: 'tính lộ trình',
    clone: 'sao chép kế hoạch bay',
    load: 'tải kế hoạch bay',
    save: 'lưu kế hoạch bay',
  };
  return `Không thể ${actionLabel[action]}. Hãy thử lại.`;
}
