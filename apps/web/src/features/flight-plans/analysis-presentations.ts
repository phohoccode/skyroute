export const analysisProgressStages = [
  'QUEUED',
  'SNAPSHOT_VALIDATION',
  'ROUTE_PREPARATION',
  'RESTRICTED_ZONE_ANALYSIS',
  'WEATHER_DATA_COLLECTION',
  'WEATHER_EVALUATION',
  'TERRAIN_DATA_COLLECTION',
  'TERRAIN_EVALUATION',
  'BATTERY_ESTIMATION',
  'HARD_RULE_EVALUATION',
  'SAFETY_SCORING',
  'SEGMENT_PROCESSING',
  'FINALIZING',
  'COMPLETED',
  'FAILED',
] as const;

export type AnalysisProgressStage = (typeof analysisProgressStages)[number];

type AnalysisStagePresentation = Readonly<{ description: string; title: string }>;

export const analysisStagePresentations = {
  BATTERY_ESTIMATION: {
    description: 'Đang ước tính mức tiêu thụ và dự trữ pin theo lộ trình.',
    title: 'Ước tính pin',
  },
  COMPLETED: {
    description: 'Kết quả mới nhất đã sẵn sàng để xem xét.',
    title: 'Hoàn tất phân tích',
  },
  FAILED: {
    description: 'Phân tích đã dừng trước khi hoàn tất.',
    title: 'Phân tích bị gián đoạn',
  },
  FINALIZING: {
    description: 'Đang lưu kết quả và hoàn thiện báo cáo.',
    title: 'Hoàn thiện kết quả',
  },
  HARD_RULE_EVALUATION: {
    description: 'Đang kiểm tra các quy tắc có thể chặn kế hoạch.',
    title: 'Kiểm tra quy tắc an toàn',
  },
  QUEUED: {
    description: 'Hệ thống đang tiếp nhận yêu cầu phân tích.',
    title: 'Đang chờ xử lý',
  },
  RESTRICTED_ZONE_ANALYSIS: {
    description: 'Đang đối chiếu lộ trình với các khu vực hạn chế.',
    title: 'Kiểm tra khu vực hạn chế',
  },
  ROUTE_PREPARATION: {
    description: 'Đang chuẩn bị các chặng và điểm lấy mẫu trên lộ trình.',
    title: 'Chuẩn bị lộ trình',
  },
  SAFETY_SCORING: {
    description: 'Đang tổng hợp phát hiện và tính điểm an toàn.',
    title: 'Tổng hợp đánh giá',
  },
  SEGMENT_PROCESSING: {
    description: 'Đang kiểm tra từng chặng của lộ trình.',
    title: 'Kiểm tra các chặng bay',
  },
  SNAPSHOT_VALIDATION: {
    description: 'Đang kiểm tra kế hoạch đã lưu.',
    title: 'Kiểm tra dữ liệu kế hoạch',
  },
  TERRAIN_DATA_COLLECTION: {
    description: 'Đang thu thập cao độ địa hình dọc theo lộ trình.',
    title: 'Thu thập dữ liệu địa hình',
  },
  TERRAIN_EVALUATION: {
    description: 'Đang đánh giá khoảng cách giữa lộ trình và địa hình.',
    title: 'Đánh giá địa hình',
  },
  WEATHER_DATA_COLLECTION: {
    description: 'Đang thu thập dự báo tại các điểm trên lộ trình.',
    title: 'Thu thập dữ liệu thời tiết',
  },
  WEATHER_EVALUATION: {
    description: 'Đang đánh giá gió, mưa và tầm nhìn theo giới hạn của drone.',
    title: 'Đánh giá thời tiết',
  },
} satisfies Record<AnalysisProgressStage, AnalysisStagePresentation>;

export function getAnalysisStagePresentation(stage: string): AnalysisStagePresentation {
  return Object.hasOwn(analysisStagePresentations, stage)
    ? analysisStagePresentations[stage as AnalysisProgressStage]
    : {
        description: 'Hệ thống đang tiếp tục xử lý kế hoạch bay.',
        title: 'Đang phân tích',
      };
}

export const readyEligibilityReasons = [
  'ANALYSIS_NOT_COMPLETED',
  'ANALYSIS_NOT_LATEST',
  'ANALYSIS_ROUTE_OUTDATED',
  'ANALYSIS_INPUT_OUTDATED',
  'ANALYSIS_RULE_VERSION_INVALID',
  'BLOCKING_FINDINGS_PRESENT',
  'UNRESOLVED_RULE_RESULTS',
  'SAFETY_STATUS_NOT_READY_CANDIDATE',
  'SAFETY_CONFIDENCE_TOO_LOW',
  'PROVIDER_DATA_MISSING',
  'PROVIDER_DATA_EXPIRED',
  'PROVIDER_DATA_STALE',
  'PROVIDER_COVERAGE_INCOMPLETE',
  'BATTERY_CONFIDENCE_TOO_LOW',
  'BATTERY_RESERVE_NOT_CONFIRMED',
] as const;

export type ReadyEligibilityReason = (typeof readyEligibilityReasons)[number];

export const readyEligibilityReasonMessages = {
  ANALYSIS_INPUT_OUTDATED: 'Dữ liệu kế hoạch đã thay đổi sau lần phân tích này.',
  ANALYSIS_NOT_COMPLETED: 'Phân tích chưa hoàn tất.',
  ANALYSIS_NOT_LATEST: 'Đây không phải kết quả phân tích mới nhất của kế hoạch.',
  ANALYSIS_ROUTE_OUTDATED: 'Lộ trình đã thay đổi sau lần phân tích này.',
  ANALYSIS_RULE_VERSION_INVALID: 'Bộ quy tắc dùng cho kết quả này không còn đủ điều kiện.',
  BATTERY_CONFIDENCE_TOO_LOW: 'Mức tin cậy của ước tính pin còn thấp.',
  BATTERY_RESERVE_NOT_CONFIRMED: 'Chưa xác nhận được mức pin dự phòng khi quay về.',
  BLOCKING_FINDINGS_PRESENT: 'Kế hoạch còn vấn đề chặn cần được xử lý.',
  PROVIDER_COVERAGE_INCOMPLETE: 'Dữ liệu đầu vào chưa bao phủ đủ lộ trình.',
  PROVIDER_DATA_EXPIRED: 'Một số dữ liệu đầu vào đã hết hiệu lực.',
  PROVIDER_DATA_MISSING: 'Kết quả còn thiếu dữ liệu đầu vào bắt buộc.',
  PROVIDER_DATA_STALE: 'Một số dữ liệu đầu vào cần được cập nhật.',
  SAFETY_CONFIDENCE_TOO_LOW: 'Mức tin cậy của phân tích còn thấp.',
  SAFETY_STATUS_NOT_READY_CANDIDATE: 'Kế hoạch chưa đạt điều kiện để đánh dấu sẵn sàng.',
  UNRESOLVED_RULE_RESULTS: 'Một số quy tắc an toàn chưa có kết quả rõ ràng.',
} satisfies Record<ReadyEligibilityReason, string>;

export function getReadyEligibilityReasonMessage(reason: string): string {
  return Object.hasOwn(readyEligibilityReasonMessages, reason)
    ? readyEligibilityReasonMessages[reason as ReadyEligibilityReason]
    : 'Kế hoạch còn điều kiện cần được kiểm tra trước khi đánh dấu sẵn sàng.';
}

const providerLabels = {
  OPEN_METEO: 'Open-Meteo',
  RESTRICTED_ZONES: 'Dữ liệu khu vực hạn chế của SkyRoute',
} as const;

export function getAnalysisProviderLabel(provider: string | null | undefined): string {
  if (provider === null || provider === undefined) return 'Nguồn dữ liệu chưa xác định';
  return Object.hasOwn(providerLabels, provider)
    ? providerLabels[provider as keyof typeof providerLabels]
    : 'Nguồn dữ liệu chưa xác định';
}

export function getRestrictedZoneDataQualityLabel(value: string): string {
  if (value === 'DEMO') return 'Dữ liệu minh họa';
  if (value === 'UNKNOWN') return 'Chưa xác định chất lượng';
  return 'Chất lượng chưa xác định';
}

const verticalDatumLabels: Readonly<Record<string, string>> = {
  ELLIPSOID: 'Độ cao theo ellipsoid',
  MSL: 'Độ cao so với mực nước biển trung bình',
  PROVIDER_DEFINED: 'Mốc độ cao do nguồn dữ liệu xác định',
  UNKNOWN: 'Chưa xác định mốc độ cao',
};

export function getVerticalDatumLabel(value: string | null): string {
  if (value === null) return 'Không có dữ liệu';
  return verticalDatumLabels[value] ?? 'Chưa xác định mốc độ cao';
}

const reportDisclaimerMessages: Readonly<Record<string, string>> = {
  'Safety results support planning decisions and are not a guarantee of safe or lawful flight.':
    'Kết quả chỉ hỗ trợ lập kế hoạch, không bảo đảm chuyến bay an toàn hoặc phù hợp pháp luật.',
  'This report is outdated because the flight plan route or analysis inputs have changed.':
    'Báo cáo này đã cũ vì lộ trình hoặc dữ liệu đầu vào của kế hoạch đã thay đổi.',
};

export function getReportDisclaimerMessage(value: string): string {
  return (
    reportDisclaimerMessages[value] ??
    'Kết quả chỉ hỗ trợ quyết định trước chuyến bay và cần được đối chiếu với điều kiện thực tế.'
  );
}
