import { describe, expect, it } from 'vitest';

import { ApiClientError } from '@web/features/auth/api/api-client';
import { getDroneErrorMessage } from '@web/features/drones/errors/drone-error-messages';

function apiError(code: string, status: number, retryAfterSeconds?: number): ApiClientError {
  return new ApiClientError('Sensitive backend detail', {
    code,
    correlationId: 'correlation-id',
    status,
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
  });
}

describe('getDroneErrorMessage', () => {
  it.each([
    [
      apiError('INVALID_ACCESS_TOKEN', 401),
      'Phiên đã kết thúc. Vui lòng đăng nhập lại để tiếp tục.',
    ],
    [
      apiError('NOT_FOUND', 404),
      'Mục này không còn khả dụng hoặc bạn không có quyền truy cập. Hãy làm mới danh sách và thử lại.',
    ],
    [apiError('RATE_LIMITED', 429, 30), 'Đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau 30 giây.'],
    [
      apiError('SERVER_ERROR', 500),
      'Dịch vụ tạm thời không khả dụng. Vui lòng thử lại sau ít phút.',
    ],
  ])('maps safe user-facing errors without exposing backend details', (error, message) => {
    expect(getDroneErrorMessage(error, 'save')).toBe(message);
    expect(getDroneErrorMessage(error, 'save')).not.toContain('Sensitive backend detail');
  });
});
