import { ApiClientError } from '@web/features/auth/api/api-client';

export type FlightLogAction = 'confirm' | 'create' | 'load' | 'mark-invalid' | 'upload';

export function getFlightLogErrorMessage(error: unknown, action: FlightLogAction): string {
  if (error instanceof ApiClientError) {
    switch (error.options.code) {
      case 'INVALID_ACCESS_TOKEN':
      case 'UNAUTHORIZED':
        return 'Phiên đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.';
      case 'FLIGHT_LOG_NOT_FOUND':
        return 'Nhật ký chuyến bay này không khả dụng.';
      case 'FLIGHT_LOG_CONFIRMATION_INCOMPLETE':
        return 'Nhật ký chuyến bay vẫn cần được xử lý hoặc bổ sung dữ liệu thực tế bắt buộc trước khi xác nhận.';
      case 'FLIGHT_LOG_STATUS_TRANSITION_INVALID':
        return 'Thao tác chất lượng này không áp dụng cho trạng thái hiện tại của nhật ký chuyến bay.';
      case 'FLIGHT_LOG_CSV_VALIDATION_FAILED':
        return 'Không thể xác thực tệp CSV. Vui lòng xem các yêu cầu được liệt kê và thử lại.';
      case 'FLIGHT_LOG_PROCESSING_ENQUEUE_FAILED':
        return 'Tệp CSV đã được nhận nhưng xử lý tạm thời không khả dụng. Vui lòng thử lại sau.';
      case 'FLIGHT_LOG_SOURCE_STORAGE_FAILED':
      case 'FLIGHT_LOG_SOURCE_INTEGRITY_FAILED':
        return 'Không thể lưu tệp CSV an toàn. Vui lòng tải lên lại.';
      default:
        if (error.options.status === 0)
          return 'Mạng không khả dụng. Vui lòng kiểm tra kết nối và thử lại.';
        if (error.options.status >= 500)
          return 'SkyRoute tạm thời không khả dụng. Vui lòng thử lại sau ít phút.';
    }
  }
  const labels: Record<FlightLogAction, string> = {
    confirm: 'xác nhận nhật ký chuyến bay này',
    create: 'tạo nhật ký chuyến bay thủ công',
    load: 'tải nhật ký chuyến bay',
    'mark-invalid': 'đánh dấu nhật ký chuyến bay này không hợp lệ',
    upload: 'tải tệp CSV lên',
  };
  return `Không thể ${labels[action]}. Vui lòng thử lại.`;
}
