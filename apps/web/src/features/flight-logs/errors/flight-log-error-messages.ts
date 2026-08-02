import { ApiClientError } from '@web/features/auth/api/api-client';

export type FlightLogAction = 'confirm' | 'create' | 'link' | 'load' | 'mark-invalid' | 'upload';

export function getFlightLogErrorMessage(error: unknown, action: FlightLogAction): string {
  if (error instanceof ApiClientError) {
    switch (error.options.code) {
      case 'INVALID_ACCESS_TOKEN':
      case 'UNAUTHORIZED':
        return 'Phiên đã hết hạn. Hãy đăng nhập lại để tiếp tục.';
      case 'FLIGHT_LOG_NOT_FOUND':
        return 'Nhật ký chuyến bay này không khả dụng.';
      case 'FLIGHT_LOG_CONFIRMATION_INCOMPLETE':
        return 'Nhật ký chuyến bay vẫn cần được xử lý hoặc bổ sung dữ liệu thực tế bắt buộc trước khi xác nhận.';
      case 'FLIGHT_LOG_STATUS_TRANSITION_INVALID':
        return 'Thao tác chất lượng này không áp dụng cho trạng thái hiện tại của nhật ký chuyến bay.';
      case 'FLIGHT_LOG_ANALYSIS_PLAN_MISMATCH':
        return 'Kết quả phân tích không thuộc kế hoạch bay đã chọn.';
      case 'FLIGHT_LOG_ANALYSIS_NOT_COMPLETED':
        return 'Kết quả phân tích chưa hoàn thành. Hãy chọn một kết quả khác.';
      case 'FLIGHT_LOG_ANALYSIS_ROUTE_VERSION_MISMATCH':
        return 'Kết quả phân tích thuộc phiên bản lộ trình khác. Hãy chạy hoặc chọn kết quả phù hợp.';
      case 'FLIGHT_LOG_PREDICTION_DATA_INCOMPLETE':
        return 'Kết quả phân tích chưa có đủ dữ liệu dự đoán để so sánh.';
      case 'FLIGHT_LOG_CSV_VALIDATION_FAILED':
        return 'Tệp CSV chưa đúng định dạng. Hãy xem các yêu cầu được liệt kê rồi thử lại.';
      case 'FLIGHT_LOG_PROCESSING_ENQUEUE_FAILED':
        return 'Tệp CSV đã được nhận nhưng chưa thể xử lý. Hãy thử lại sau.';
      case 'FLIGHT_LOG_SOURCE_STORAGE_FAILED':
      case 'FLIGHT_LOG_SOURCE_INTEGRITY_FAILED':
        return 'Không thể lưu tệp CSV. Hãy tải tệp lên lại.';
      default:
        if (error.options.status === 0)
          return 'Không có kết nối mạng. Hãy kiểm tra kết nối rồi thử lại.';
        if (error.options.status >= 500)
          return 'SkyRoute tạm thời không khả dụng. Hãy thử lại sau ít phút.';
    }
  }
  const labels: Record<FlightLogAction, string> = {
    confirm: 'xác nhận nhật ký chuyến bay này',
    create: 'tạo nhật ký chuyến bay thủ công',
    link: 'cập nhật liên kết kế hoạch và kết quả phân tích',
    load: 'tải nhật ký chuyến bay',
    'mark-invalid': 'đánh dấu nhật ký chuyến bay này không hợp lệ',
    upload: 'tải tệp CSV lên',
  };
  return `Không thể ${labels[action]}. Hãy thử lại.`;
}
