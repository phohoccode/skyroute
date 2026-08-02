import { ApiClientError } from '@web/features/auth/api/api-client';

type DroneAction = 'archive' | 'load' | 'save';

function retryAfterMessage(retryAfterSeconds: number | undefined): string {
  return retryAfterSeconds === undefined
    ? 'Đã gửi quá nhiều yêu cầu. Hãy chờ một lúc rồi thử lại.'
    : `Đã gửi quá nhiều yêu cầu. Hãy thử lại sau ${retryAfterSeconds} giây.`;
}

export function getDroneErrorMessage(error: unknown, action: DroneAction): string {
  if (!(error instanceof ApiClientError)) {
    return 'Không có kết nối mạng. Hãy kiểm tra kết nối rồi thử lại.';
  }

  if (error.options.status === 401 || error.options.code === 'INVALID_ACCESS_TOKEN') {
    return 'Phiên đã kết thúc. Hãy đăng nhập lại để tiếp tục.';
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
    return 'Dịch vụ tạm thời không khả dụng. Hãy thử lại sau ít phút.';
  }

  if (error.options.code === 'API_NOT_CONFIGURED') {
    return 'SkyRoute chưa được cấu hình đầy đủ. Hãy liên hệ quản trị viên.';
  }

  return action === 'load'
    ? 'Không thể tải danh sách. Hãy thử lại.'
    : action === 'archive'
      ? 'Không thể lưu trữ mục này. Hãy thử lại.'
      : 'Không thể lưu thay đổi. Hãy kiểm tra biểu mẫu rồi thử lại.';
}
