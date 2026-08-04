import type { AnalysisState } from './api/analysis-api';
import type { AnalysisEligibility } from './analysis-eligibility';

export type AnalysisFailurePresentation = Readonly<{
  actionLabel: string | null;
  description: string;
  nextAction: string;
  retryMode:
    'retry-now' | 'save-and-retry' | 'edit-plan' | 'wait-and-retry' | 'contact-admin' | 'none';
  targetSection?: 'route' | 'battery' | 'time' | 'weather';
  title: string;
}>;

const routeFailureCodes = new Set([
  'ANALYSIS_INPUT_INCOMPLETE',
  'ANALYSIS_JOB_INVALID',
  'WEATHER_MINIMUM_COVERAGE_NOT_MET',
  'WEATHER_ROUTE_COVERAGE_INCOMPLETE',
  'WEATHER_SAMPLE_SELECTION_FAILED',
]);

const timeFailureCodes = new Set([
  'WEATHER_FORECAST_TIME_UNSUPPORTED',
  'WEATHER_FORECAST_UNAVAILABLE',
  'WEATHER_FORECAST_WINDOW_UNAVAILABLE',
]);

const batteryFailureCodes = new Set([
  'ANALYSIS_BATTERY_ESTIMATION_FAILED',
  'ANALYSIS_BATTERY_UNAVAILABLE',
  'BATTERY_ESTIMATION_UNAVAILABLE',
]);

const invalidReserveFailureCodes = new Set([
  'BATTERY_RESERVE_CONFIG_INVALID',
  'BATTERY_RESERVE_INPUT_INVALID',
]);

const administrationFailureCodes = new Set([
  'WEATHER_PROVIDER_CONFIGURATION_INVALID',
  'WEATHER_PROVIDER_RESPONSE_INVALID',
  'WEATHER_RESPONSE_INVALID',
]);

export function getAnalysisFailurePresentation(
  state: AnalysisState,
  eligibility: AnalysisEligibility,
): AnalysisFailurePresentation {
  if (!eligibility.eligible && eligibility.reason === 'UNSAVED_CHANGES') {
    return {
      actionLabel: 'Lưu và phân tích lại',
      description: 'Kế hoạch có thay đổi chưa lưu sau lần phân tích này.',
      nextAction:
        'Lưu kế hoạch trước; SkyRoute chỉ bắt đầu phân tích khi máy chủ trả về phiên bản mới.',
      retryMode: 'save-and-retry',
      targetSection: 'route',
      title: 'Kế hoạch đã thay đổi',
    };
  }

  if (state.outdated) {
    return {
      actionLabel: 'Chỉnh sửa lộ trình',
      description: `Lần phân tích này dùng phiên bản lộ trình ${state.routeVersion}, không phải phiên bản đã lưu hiện tại.`,
      nextAction: 'Quay lại lộ trình hiện tại, kiểm tra dữ liệu rồi bắt đầu một phân tích mới.',
      retryMode: 'edit-plan',
      targetSection: 'route',
      title: 'Kết quả thuộc phiên bản lộ trình trước',
    };
  }

  const code = state.failure?.code ?? 'UNKNOWN';
  if (invalidReserveFailureCodes.has(code)) {
    return {
      actionLabel: 'Chỉnh pin và thời gian',
      description: 'Tỷ lệ pin dự phòng trong kế hoạch không hợp lệ.',
      nextAction: 'Chọn tỷ lệ từ 0% đến 100%, lưu kế hoạch rồi bắt đầu một phân tích mới.',
      retryMode: 'edit-plan',
      targetSection: 'battery',
      title: 'Cần kiểm tra tỷ lệ pin dự phòng',
    };
  }
  if (routeFailureCodes.has(code)) {
    return {
      actionLabel: 'Chỉnh sửa lộ trình',
      description: 'Dữ liệu thời tiết chưa bao phủ một phần lộ trình đã lưu.',
      nextAction:
        'Kiểm tra các điểm hành trình hoặc chọn lộ trình khác, sau đó lưu và phân tích lại.',
      retryMode: 'edit-plan',
      targetSection: 'route',
      title: 'Lộ trình cần được kiểm tra',
    };
  }
  if (timeFailureCodes.has(code)) {
    return {
      actionLabel: 'Chọn lại thời gian',
      description: 'Chưa có dữ liệu dự báo phù hợp cho thời gian bay đã chọn.',
      nextAction: 'Chọn thời gian nằm trong khoảng dự báo, lưu kế hoạch rồi phân tích lại.',
      retryMode: 'edit-plan',
      targetSection: 'time',
      title: 'Thời gian nằm ngoài khoảng dự báo',
    };
  }
  if (batteryFailureCodes.has(code)) {
    return {
      actionLabel: 'Chọn lại pin',
      description: 'Pin đã chọn không còn đủ dữ liệu hợp lệ để phân tích kế hoạch này.',
      nextAction: 'Chọn một pin đang hoạt động và lưu kế hoạch trước khi phân tích lại.',
      retryMode: 'edit-plan',
      targetSection: 'battery',
      title: 'Cần kiểm tra pin',
    };
  }
  if (administrationFailureCodes.has(code)) {
    return {
      actionLabel: null,
      description: 'Dữ liệu từ dịch vụ thời tiết không thể được xác minh an toàn.',
      nextAction: 'Hãy liên hệ quản trị viên và cung cấp thời điểm xảy ra lỗi.',
      retryMode: 'contact-admin',
      targetSection: 'weather',
      title: 'Cấu hình dữ liệu cần được kiểm tra',
    };
  }
  if (state.failure?.retryable === true || state.retryable === true) {
    return {
      actionLabel: 'Phân tích lại',
      description: 'Dịch vụ dữ liệu tạm thời chưa phản hồi đầy đủ cho lần phân tích này.',
      nextAction: 'Bạn có thể tạo một lần phân tích mới với cùng kế hoạch đã lưu.',
      retryMode: 'retry-now',
      targetSection: 'weather',
      title: 'Dịch vụ dữ liệu tạm thời gián đoạn',
    };
  }

  return {
    actionLabel: null,
    description: 'Không thể hoàn tất lần phân tích này với dữ liệu hiện có.',
    nextAction: 'Kiểm tra lại kế hoạch. Nếu lỗi tiếp tục xảy ra, hãy liên hệ quản trị viên.',
    retryMode: 'none',
    title: 'Phân tích chưa hoàn tất',
  };
}
