import { ApiClientError } from '@web/features/auth/api/api-client';
import { DRONE_SPECIFICATION_UNAVAILABLE_MESSAGE } from '@web/features/flight-plans/errors/flight-plan-error-messages';

export type FlightPlanTemplateAction =
  | 'archive'
  | 'create'
  | 'create-version'
  | 'discard-version'
  | 'load'
  | 'load-detail'
  | 'load-discover'
  | 'load-mine'
  | 'load-saved'
  | 'load-used'
  | 'load-versions'
  | 'load-reviews'
  | 'publish'
  | 'publish-version'
  | 'save'
  | 'unsave'
  | 'unpublish'
  | 'update'
  | 'update-poi'
  | 'upload-media'
  | 'update-media'
  | 'set-cover'
  | 'reorder-media'
  | 'remove-media'
  | 'rate'
  | 'remove-rating'
  | 'remove-review'
  | 'report'
  | 'use';

export function getFlightPlanTemplateErrorMessage(
  error: unknown,
  action: FlightPlanTemplateAction,
): string {
  if (error instanceof ApiClientError) {
    switch (error.options.code) {
      case 'FLIGHT_PLAN_TEMPLATE_NOT_FOUND':
        return 'Mẫu kế hoạch không còn khả dụng.';
      case 'FLIGHT_PLAN_TEMPLATE_SOURCE_INCOMPLETE':
        return 'Kế hoạch nguồn cần có điểm xuất phát và ít nhất một điểm hành trình.';
      case 'FLIGHT_PLAN_TEMPLATE_STATE_CONFLICT':
        return 'Trạng thái hiện tại của mẫu không cho phép thao tác này. Hãy tải lại và thử lại.';
      case 'FLIGHT_PLAN_TEMPLATE_SAVE_NOT_ALLOWED':
        return 'Chỉ có thể lưu mẫu công khai của người dùng khác.';
      case 'FLIGHT_PLAN_TEMPLATE_PENDING_VERSION_EXISTS':
        return 'Mẫu đã có một phiên bản đang chờ phát hành. Hãy xử lý phiên bản đó trước.';
      case 'FLIGHT_PLAN_TEMPLATE_VERSION_NOT_FOUND':
        return 'Phiên bản lộ trình không còn khả dụng. Hãy tải lại trang.';
      case 'FLIGHT_PLAN_TEMPLATE_MEDIA_NOT_FOUND':
        return 'Ảnh không còn thuộc thư viện của mẫu. Hãy tải lại trang.';
      case 'FLIGHT_PLAN_TEMPLATE_MEDIA_INVALID':
        return 'Ảnh không hợp lệ. Chỉ dùng JPEG, PNG hoặc WebP tĩnh trong giới hạn cho phép.';
      case 'FLIGHT_PLAN_TEMPLATE_MEDIA_LIMIT_EXCEEDED':
        return 'Mẫu đã đạt giới hạn 8 ảnh. Hãy xóa một ảnh trước khi tải thêm.';
      case 'FLIGHT_PLAN_TEMPLATE_MEDIA_STORAGE_FAILED':
        return 'Kho ảnh tạm thời không khả dụng. Hãy thử lại sau ít phút.';
      case 'FLIGHT_PLAN_TEMPLATE_RATING_NOT_ALLOWED':
        return 'Bạn chưa thể đánh giá mẫu này. Hãy tạo và lưu một kế hoạch từ mẫu rồi thử lại.';
      case 'FLIGHT_PLAN_TEMPLATE_RATING_VERSION_NOT_ELIGIBLE':
        return 'Phiên bản đã chọn không còn thuộc các phiên bản bạn đã sử dụng. Hãy tải lại trang.';
      case 'FLIGHT_PLAN_TEMPLATE_REPORT_ALREADY_OPEN':
        return 'Bạn đã gửi báo cáo cho nội dung này. Quản trị viên sẽ xem xét.';
      case 'FLIGHT_PLAN_TEMPLATE_REPORT_NOT_ALLOWED':
        return 'Nội dung này không còn khả dụng để báo cáo. Hãy tải lại trang.';
      case 'FLIGHT_PLAN_TEMPLATE_REPORT_RATE_LIMITED':
        return 'Bạn đã gửi nhiều báo cáo trong thời gian ngắn. Hãy thử lại sau.';
      case 'FLIGHT_PLAN_NOT_FOUND':
        return 'Kế hoạch nguồn không còn khả dụng.';
      case 'USER_DRONE_UNAVAILABLE':
        return 'Drone đã chọn không còn khả dụng. Hãy chọn drone đang hoạt động khác.';
      case 'BATTERY_UNAVAILABLE':
        return 'Pin đã chọn không còn khả dụng. Hãy chọn pin đang hoạt động khác.';
      case 'BATTERY_DRONE_MISMATCH':
        return 'Hãy chọn pin được gán cho drone đã chọn.';
      case 'DRONE_SPECIFICATION_UNAVAILABLE':
        return DRONE_SPECIFICATION_UNAVAILABLE_MESSAGE;
      case 'WAYPOINT_SPEED_EXCEEDS_DRONE_LIMIT':
        return 'Tốc độ trong mẫu vượt giới hạn của drone đã chọn. Hãy điều chỉnh lộ trình hoặc chọn drone phù hợp.';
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
  if (action === 'report') return 'Không thể gửi báo cáo. Hãy thử lại.';
  const label: Record<Exclude<FlightPlanTemplateAction, 'report'>, string> = {
    archive: 'lưu trữ mẫu kế hoạch',
    create: 'lưu mẫu kế hoạch',
    'create-version': 'tạo phiên bản lộ trình',
    'discard-version': 'hủy phiên bản lộ trình',
    load: 'tải mẫu kế hoạch',
    'load-detail': 'tải chi tiết mẫu kế hoạch',
    'load-discover': 'tải danh sách mẫu công khai',
    'load-mine': 'tải danh sách mẫu của bạn',
    'load-saved': 'tải danh sách mẫu đã lưu',
    'load-used': 'tải lịch sử mẫu đã sử dụng',
    'load-versions': 'tải lịch sử phiên bản',
    'load-reviews': 'tải các nhận xét',
    publish: 'công bố mẫu kế hoạch',
    'publish-version': 'phát hành phiên bản lộ trình',
    save: 'cập nhật mẫu đã lưu',
    unsave: 'bỏ lưu mẫu kế hoạch',
    unpublish: 'hủy công bố mẫu kế hoạch',
    update: 'cập nhật mẫu kế hoạch',
    'update-poi': 'cập nhật điểm nổi bật',
    'upload-media': 'tải ảnh lên',
    'update-media': 'cập nhật thông tin ảnh',
    'set-cover': 'đặt ảnh bìa',
    'reorder-media': 'sắp xếp thư viện ảnh',
    'remove-media': 'xóa ảnh',
    rate: 'lưu đánh giá',
    'remove-rating': 'xóa đánh giá',
    'remove-review': 'xóa nhận xét',
    use: 'tạo kế hoạch từ mẫu',
  };
  return `Không thể ${label[action]}. Hãy thử lại.`;
}
