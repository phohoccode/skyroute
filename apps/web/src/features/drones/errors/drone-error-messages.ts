import { ApiClientError } from '@web/features/auth/api/api-client';

type DroneAction = 'archive' | 'load' | 'save';

function retryAfterMessage(retryAfterSeconds: number | undefined): string {
  return retryAfterSeconds === undefined
    ? 'Đã gửi quá nhiều yêu cầu. Vui lòng chờ một lúc rồi thử lại.'
    : `Đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau ${retryAfterSeconds} giây.`;
}

export function getDroneErrorMessage(error: unknown, action: DroneAction): string {
  if (!(error instanceof ApiClientError)) {
    return 'Mạng không khả dụng. Vui lòng kiểm tra kết nối và thử lại.';
  }

  if (error.options.status === 401 || error.options.code === 'INVALID_ACCESS_TOKEN') {
    return 'Phiên đã kết thúc. Vui lòng đăng nhập lại để tiếp tục.';
  }

  if (error.options.status === 429) {
    return retryAfterMessage(error.options.retryAfterSeconds);
  }

  if (error.options.status === 404) {
    return 'Mục này không còn khả dụng hoặc bạn không có quyền truy cập. Hãy làm mới danh sách và thử lại.';
  }

  if (error.options.status === 409) {
    return 'Thay đổi này xung đột với dữ liệu hiện tại. Hãy làm mới danh sách và thử lại.';
  }

  if (error.options.status >= 500) {
    return 'Dịch vụ tạm thời không khả dụng. Vui lòng thử lại sau ít phút.';
  }

  if (error.options.code === 'API_NOT_CONFIGURED') {
    return 'Điểm cuối API chưa được cấu hình cho môi trường này.';
  }

  return action === 'load'
    ? 'Không thể tải danh sách. Vui lòng thử lại.'
    : action === 'archive'
      ? 'Không thể lưu trữ mục này. Vui lòng thử lại.'
      : 'Không thể lưu thay đổi. Vui lòng kiểm tra biểu mẫu và thử lại.';
}
