const componentLabels: Readonly<Record<string, string>> = {
  ANALYSIS_PROVIDERS: 'Nguồn dữ liệu phân tích',
  ANALYSIS_QUEUE: 'Hàng đợi phân tích',
  API: 'API SkyRoute',
  MALWARE_SCANNER: 'Trình quét mã độc',
  MIGRATIONS: 'Phiên bản cơ sở dữ liệu',
  MYSQL: 'MySQL',
  OBJECT_STORAGE: 'Lưu trữ tệp',
  REDIS: 'Redis',
};

export function getOperationsComponentLabel(value: string): string {
  if (value === 'PROVIDER_WEATHER_OPEN_METEO') return 'Nguồn thời tiết Open-Meteo';
  if (value === 'PROVIDER_TERRAIN_OPEN_METEO') return 'Nguồn địa hình Open-Meteo';
  if (value.startsWith('PROVIDER_RESTRICTED_ZONES_')) return 'Nguồn khu vực hạn chế';
  return componentLabels[value] ?? 'Thành phần hệ thống';
}

const queueLabels: Readonly<Record<string, string>> = {
  'flight-analysis': 'Phân tích chuyến bay',
  'flight-log-malware-scan': 'Quét bảo mật nhật ký bay',
  'flight-log-processing': 'Xử lý nhật ký bay',
};

export function getQueueLabel(value: string): string {
  return queueLabels[value] ?? 'Hàng đợi hệ thống';
}

export function getReadinessMessage(code: string): string {
  if (code === 'MIGRATIONS_PENDING') return 'Còn thay đổi cơ sở dữ liệu chưa được áp dụng.';
  if (code === 'CLAMAV_READY') return 'ClamAV đang phản hồi và sẵn sàng quét tệp.';
  if (code === 'CLAMAV_UNREACHABLE') return 'Không thể kết nối tới dịch vụ quét mã độc.';
  if (code === 'CLAMAV_NOT_READY') return 'Dịch vụ quét mã độc đang khởi động.';
  if (code === 'DETERMINISTIC_TEST_ACTIVE')
    return 'Môi trường đang dùng bộ quét kiểm thử, không phải phần mềm chống mã độc thực tế.';
  if (code === 'SCANNER_NOT_CONFIGURED') return 'Trình quét mã độc chưa được cấu hình.';
  if (code.endsWith('_READY')) return 'Thành phần này đã sẵn sàng.';
  if (code.endsWith('_DOWN')) return 'Thành phần này hiện không khả dụng.';
  if (code.endsWith('_CHECK_FAILED')) return 'Không thể kiểm tra trạng thái thành phần này.';
  if (code.endsWith('_CHECK_UNAVAILABLE')) return 'Chưa có phép kiểm tra cho thành phần này.';
  return 'Chưa xác định được mức sẵn sàng của thành phần này.';
}

export function getProviderComponentDescription(
  key: string,
  status: string,
  scannerAssurance?: 'LIVE_ANTIVIRUS' | 'TEST_SCANNER' | 'UNAVAILABLE',
): string {
  if (key === 'MALWARE_SCANNER') {
    if (scannerAssurance === 'LIVE_ANTIVIRUS') return 'ClamAV đang phản hồi và sẵn sàng quét tệp.';
    if (scannerAssurance === 'TEST_SCANNER')
      return 'Môi trường hiện không sử dụng phần mềm chống mã độc thực tế.';
    return status === 'UNKNOWN'
      ? 'Chưa xác định được trạng thái dịch vụ quét mã độc.'
      : 'Không thể kết nối tới dịch vụ quét mã độc.';
  }
  const label = getOperationsComponentLabel(key);
  if (status === 'UP') return `${label} đang hoạt động bình thường.`;
  if (status === 'DEGRADED') return `${label} đang suy giảm. Hãy kiểm tra dữ liệu và độ trễ.`;
  if (status === 'DOWN') return `${label} không khả dụng. Hãy kiểm tra dịch vụ liên quan.`;
  return `Chưa xác định được trạng thái của ${label.toLocaleLowerCase('vi-VN')}.`;
}

export function getOperationalAlertTitle(code: string): string {
  if (code.startsWith('QUEUE_BACKLOG_')) return 'Hàng đợi đang tồn đọng';
  if (code.startsWith('QUEUE_DOWN_')) return 'Hàng đợi không khả dụng';
  if (code.startsWith('READINESS_')) return 'Thành phần bắt buộc chưa sẵn sàng';
  return 'Cảnh báo vận hành cần kiểm tra';
}

export function getOperationalAlertDescription(code: string): string {
  if (code.startsWith('QUEUE_BACKLOG_'))
    return 'Số yêu cầu chờ xử lý đã vượt ngưỡng vận hành. Hãy kiểm tra hàng đợi liên quan.';
  if (code.startsWith('QUEUE_DOWN_'))
    return 'Không thể đọc trạng thái hàng đợi. Hãy kiểm tra dịch vụ xử lý và Redis.';
  if (code.startsWith('READINESS_'))
    return 'Một thành phần bắt buộc đang ngăn API đạt trạng thái sẵn sàng.';
  return 'Hệ thống ghi nhận một tình trạng cần quản trị viên xem xét.';
}

const runbookLabels: Readonly<Record<string, string>> = {
  'dependency-outage': 'Sự cố dịch vụ phụ thuộc',
  'failed-jobs': 'Tác vụ xử lý thất bại',
  'migration-failure': 'Lỗi cập nhật cơ sở dữ liệu',
  'provider-outage': 'Sự cố nguồn dữ liệu',
};

export function getRunbookLabel(value: string): string {
  return runbookLabels[value] ?? 'Hướng dẫn xử lý sự cố chung';
}

const runtimeErrorTitles: Readonly<Record<string, string>> = {
  QUEUE_STATUS_UNAVAILABLE: 'Không thể đọc trạng thái hàng đợi',
};

export function getRuntimeErrorTitle(value: string): string {
  return runtimeErrorTitles[value] ?? 'Lỗi vận hành cần kiểm tra';
}

const safetyRuleCategoryLabels: Readonly<Record<string, string>> = {
  BATTERY: 'Pin',
  DATA_QUALITY: 'Chất lượng dữ liệu',
  RESTRICTED_ZONE: 'Khu vực hạn chế',
  SYSTEM: 'Hệ thống',
  TERRAIN: 'Địa hình',
  WEATHER: 'Thời tiết',
};

export function getSafetyRuleCategoryLabel(value: string): string {
  return safetyRuleCategoryLabels[value] ?? 'Nhóm quy tắc khác';
}

const safetyRuleTypeLabels: Readonly<Record<string, string>> = {
  DATA_QUALITY: 'Kiểm tra chất lượng dữ liệu',
  HARD_BLOCKER: 'Quy tắc chặn',
  NON_BLOCKING: 'Cảnh báo không chặn',
  SCORE_PENALTY: 'Quy tắc trừ điểm',
};

export function getSafetyRuleTypeLabel(value: string): string {
  return safetyRuleTypeLabels[value] ?? 'Loại quy tắc chưa xác định';
}

const evaluatorLabels: Readonly<Record<string, string>> = {
  BATTERY_CAPACITY: 'Dung lượng pin',
  BATTERY_CONFIDENCE: 'Mức tin cậy của ước tính pin',
  BATTERY_RETURN_RESERVE: 'Pin dự phòng khi quay về',
  FINDING_CODE: 'Phát hiện từ phân tích',
  RESTRICTED_ZONE_PROHIBITED_INTERSECTION: 'Giao cắt khu vực cấm',
  WEATHER_GUST_LIMIT: 'Giới hạn gió giật',
  WEATHER_SUSTAINED_WIND_LIMIT: 'Giới hạn gió duy trì',
};

export function getSafetyRuleEvaluatorLabel(value: string): string {
  return evaluatorLabels[value] ?? 'Điều kiện đánh giá chưa xác định';
}

const auditFieldLabels: Readonly<Record<string, string>> = {
  archivedAt: 'Thời điểm lưu trữ',
  effectiveFrom: 'Thời điểm bắt đầu hiệu lực',
  effectiveUntil: 'Thời điểm kết thúc hiệu lực',
  moderationReason: 'Lý do kiểm duyệt',
  moderationRevision: 'Lần kiểm duyệt',
  moderationStatus: 'Trạng thái kiểm duyệt',
  publishedAt: 'Thời điểm phát hành',
  revision: 'Lần chỉnh sửa',
  role: 'Vai trò',
  status: 'Trạng thái',
  updatedAt: 'Thời điểm cập nhật',
  version: 'Phiên bản',
};

export function getAuditFieldLabel(value: string): string {
  return auditFieldLabels[value] ?? 'Trường dữ liệu khác';
}
