import {
  Archive,
  CheckCircle2,
  CircleAlert,
  Clock3,
  FileCheck2,
  FileText,
  ShieldAlert,
  Upload,
  XCircle,
} from 'lucide-react';

import {
  resolveStatusPresentation,
  type StatusPresentation,
} from '@web/components/status/status-presentation';
import type {
  FlightLogProcessingStatus,
  FlightLogQualityStatus,
  FlightLogScanAssurance,
  FlightLogScanStatus,
  FlightLogSourceType,
} from '@web/features/flight-logs/types';

export const flightLogQualityPresentations = {
  CONFIRMED: { icon: CheckCircle2, label: 'Đã xác nhận', variant: 'success' },
  INCOMPLETE: { icon: CircleAlert, label: 'Chưa hoàn chỉnh', variant: 'warning' },
  INVALID: { icon: XCircle, label: 'Không hợp lệ', variant: 'danger' },
} satisfies Record<FlightLogQualityStatus, StatusPresentation>;

export const flightLogSourcePresentations = {
  CSV_UPLOAD: { icon: Upload, label: 'Tải lên CSV', variant: 'info' },
  MANUAL: { icon: FileText, label: 'Thủ công', variant: 'neutral' },
} satisfies Record<FlightLogSourceType, StatusPresentation>;

export const flightLogProcessingPresentations = {
  COMPLETED: { icon: CheckCircle2, label: 'Hoàn thành', variant: 'success' },
  ENQUEUE_FAILED: { icon: XCircle, label: 'Chưa thể bắt đầu xử lý', variant: 'danger' },
  FAILED: { icon: XCircle, label: 'Thất bại', variant: 'danger' },
  PROCESSING: { icon: Clock3, label: 'Đang xử lý', variant: 'progress' },
  QUEUED: { icon: Clock3, label: 'Đang chờ', variant: 'progress' },
  VALIDATED: { icon: FileCheck2, label: 'Đã xác thực', variant: 'info' },
} satisfies Record<FlightLogProcessingStatus, StatusPresentation>;

export const flightLogScanPresentations = {
  CLEAN: { icon: CheckCircle2, label: 'Không phát hiện mã độc', variant: 'success' },
  INFECTED: { icon: ShieldAlert, label: 'Tệp không thể được sử dụng', variant: 'critical' },
  LEGACY_TRUSTED: {
    icon: Archive,
    label: 'Tệp được tin cậy theo quy trình cũ',
    variant: 'inactive',
  },
  QUARANTINED: { icon: ShieldAlert, label: 'Đang cách ly', variant: 'warning' },
  SCANNING: { icon: ShieldAlert, label: 'Đang quét bảo mật', variant: 'progress' },
  SCAN_FAILED: {
    icon: XCircle,
    label: 'Không thể hoàn tất kiểm tra an toàn tệp',
    variant: 'danger',
  },
  SCAN_QUEUED: { icon: Clock3, label: 'Đang chờ quét', variant: 'progress' },
} satisfies Record<FlightLogScanStatus, StatusPresentation>;

export const flightLogMetricPresentations = {
  CALCULATED: { icon: CheckCircle2, label: 'Đã tính', variant: 'success' },
  FAILED: { icon: XCircle, label: 'Thất bại', variant: 'danger' },
  UNAVAILABLE: { icon: Archive, label: 'Không khả dụng', variant: 'inactive' },
  UNDEFINED_PERCENTAGE: {
    icon: CircleAlert,
    label: 'Không xác định được tỷ lệ',
    variant: 'warning',
  },
} satisfies Record<
  'CALCULATED' | 'FAILED' | 'UNAVAILABLE' | 'UNDEFINED_PERCENTAGE',
  StatusPresentation
>;

export const getFlightLogQualityPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(flightLogQualityPresentations, status);
export const getFlightLogSourcePresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(flightLogSourcePresentations, status);
export const getFlightLogProcessingPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(flightLogProcessingPresentations, status);
export const getFlightLogScanPresentation = (
  status: string | null | undefined,
  assurance?: FlightLogScanAssurance,
) => {
  if (status === 'CLEAN' && assurance === 'TEST_SCANNER') {
    return {
      icon: CircleAlert,
      label: 'Đã kiểm tra bằng bộ quét thử nghiệm',
      variant: 'warning',
    } satisfies StatusPresentation;
  }
  if (status === 'CLEAN' && assurance !== undefined && assurance !== 'LIVE_ANTIVIRUS') {
    return {
      icon: CircleAlert,
      label: 'Không xác định bộ quét đã sử dụng',
      variant: 'warning',
    } satisfies StatusPresentation;
  }
  return resolveStatusPresentation(flightLogScanPresentations, status);
};
export const getFlightLogMetricPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(flightLogMetricPresentations, status);

export const flightLogMetricLabels = {
  BATTERY_CONSUMPTION: 'Mức tiêu thụ pin',
  BATTERY_REMAINING: 'Pin còn lại',
  DISTANCE: 'Quãng đường',
  DURATION: 'Thời lượng',
} as const;

export function getFlightLogMetricLabel(code: string): string {
  return Object.hasOwn(flightLogMetricLabels, code)
    ? flightLogMetricLabels[code as keyof typeof flightLogMetricLabels]
    : 'Chỉ số chưa xác định';
}

const qualityReasonLabels: Readonly<Record<string, string>> = {
  AWAITING_USER_CONFIRMATION: 'Đang chờ người dùng xác nhận dữ liệu',
  FLIGHT_LOG_CONFIRMED: 'Dữ liệu đã được người dùng xác nhận',
  FLIGHT_LOG_PROCESSING_RETRYABLE_FAILURE: 'Quá trình xử lý bị gián đoạn và có thể thử lại',
  FLIGHT_LOG_SOURCE_INVALID: 'Tệp nguồn không hợp lệ',
  GPS_ANOMALY_REVIEW_REQUIRED: 'Cần kiểm tra lại dữ liệu vị trí bất thường',
  MANUAL_DATA_DISPUTED: 'Dữ liệu nhập tay đang được xem xét',
  MISSING_ANALYSIS: 'Chưa liên kết kết quả phân tích để so sánh',
  MISSING_PREDICTED_DATA: 'Kết quả phân tích thiếu dữ liệu dự đoán',
  ANALYSIS_ROUTE_VERSION_MISMATCH: 'Kết quả phân tích không khớp phiên bản lộ trình',
  SECURITY_SCAN_PENDING: 'Tệp đang chờ kiểm tra bảo mật',
  USER_CONFIRMATION_REQUIRED: 'Cần người dùng xác nhận dữ liệu',
  USER_REPORTED_INACCURATE: 'Người dùng báo dữ liệu không chính xác',
};

export function getFlightLogQualityReasonLabel(code: string | null): string {
  if (code === null) return 'Chưa ghi nhận lý do bổ sung';
  return qualityReasonLabels[code] ?? 'Cần kiểm tra lại chất lượng dữ liệu';
}

export function getFlightLogProcessingFailureMessage(code: string | null): string {
  if (code === null) return 'Không ghi nhận lỗi xử lý.';
  if (code === 'FLIGHT_LOG_ENQUEUE_FAILED')
    return 'Chưa thể bắt đầu xử lý tệp. Hãy thử tải lại sau.';
  return 'Không thể hoàn tất xử lý tệp. Hãy kiểm tra dữ liệu và thử lại.';
}

export const flightLogCsvIssueLabels = {
  CSV_ALTITUDE_OUT_OF_RANGE: 'Độ cao nằm ngoài phạm vi cho phép',
  CSV_BATTERY_OUT_OF_RANGE: 'Mức pin nằm ngoài phạm vi cho phép',
  CSV_CELL_LIMIT_EXCEEDED: 'Một ô dữ liệu vượt giới hạn kích thước',
  CSV_COLUMN_LIMIT_EXCEEDED: 'Tệp có quá nhiều cột',
  CSV_DURATION_LIMIT_EXCEEDED: 'Khoảng thời gian của nhật ký quá dài',
  CSV_ENCODING_INVALID: 'Mã hóa tệp không hợp lệ',
  CSV_FILE_EMPTY: 'Tệp không có dữ liệu',
  CSV_FORMULA_VALUE_REJECTED: 'Tệp chứa công thức không được hỗ trợ',
  CSV_GPS_JUMP_SUSPECTED: 'Dữ liệu vị trí có thay đổi bất thường',
  CSV_HEADER_DUPLICATE: 'Tên cột bị trùng',
  CSV_HEADER_EMPTY: 'Có tên cột bị để trống',
  CSV_HEADER_MISSING: 'Thiếu cột bắt buộc',
  CSV_LATITUDE_OUT_OF_RANGE: 'Vĩ độ nằm ngoài phạm vi cho phép',
  CSV_LINE_LIMIT_EXCEEDED: 'Một dòng vượt giới hạn kích thước',
  CSV_LONGITUDE_OUT_OF_RANGE: 'Kinh độ nằm ngoài phạm vi cho phép',
  CSV_MIME_UNSUPPORTED: 'Định dạng tệp không được hỗ trợ',
  CSV_NUMERIC_INVALID: 'Giá trị số không hợp lệ',
  CSV_ROW_COLUMN_MISMATCH: 'Số ô không khớp với số cột',
  CSV_ROW_LIMIT_EXCEEDED: 'Tệp có quá nhiều dòng',
  CSV_SPEED_OUT_OF_RANGE: 'Tốc độ nằm ngoài phạm vi cho phép',
  CSV_STRUCTURE_INVALID: 'Cấu trúc CSV không hợp lệ',
  CSV_TIMESTAMP_DUPLICATE: 'Thời điểm bị trùng',
  CSV_TIMESTAMP_INVALID: 'Thời điểm không hợp lệ',
  CSV_TIMESTAMP_MISSING: 'Thiếu thời điểm',
  CSV_TIMESTAMP_NOT_INCREASING: 'Thời điểm không tăng theo thứ tự',
  CSV_TIMESTAMP_TIMEZONE_REQUIRED: 'Thời điểm phải có múi giờ',
  CSV_TOO_FEW_ROWS: 'Tệp chưa có đủ dòng dữ liệu',
  CSV_UNKNOWN_HEADER: 'Tệp có cột không được hỗ trợ',
} as const;

export function getFlightLogCsvIssueLabel(code: string): string {
  return Object.hasOwn(flightLogCsvIssueLabels, code)
    ? flightLogCsvIssueLabels[code as keyof typeof flightLogCsvIssueLabels]
    : 'Dữ liệu CSV cần được kiểm tra';
}
