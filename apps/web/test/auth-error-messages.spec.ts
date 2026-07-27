import { describe, expect, it } from 'vitest';

import { ApiClientError } from '@web/features/auth/api/api-client';
import { getAuthErrorMessage } from '@web/features/auth/errors/auth-error-messages';

describe('auth error messages', () => {
  it('maps validation and unavailable API responses to safe fallback messages', () => {
    const validationError = new ApiClientError('Internal validation details', {
      code: 'VALIDATION_ERROR',
      correlationId: 'correlation-id',
      status: 400,
    });
    const unavailable = new ApiClientError('Connection reset', {
      code: 'API_REQUEST_FAILED',
      correlationId: null,
      status: 0,
    });

    expect(getAuthErrorMessage(validationError, 'register')).toBe(
      'Không thể hoàn tất yêu cầu. Vui lòng thử lại.',
    );
    expect(getAuthErrorMessage(unavailable, 'login')).toBe(
      'Hiện không thể kết nối với SkyRoute. Vui lòng thử lại.',
    );
    expect(getAuthErrorMessage(new Error('network failure'), 'login')).toBe(
      'Hiện không thể kết nối với SkyRoute. Vui lòng thử lại.',
    );
  });

  it('maps rate limits to retry guidance without exposing raw API errors', () => {
    const rateLimited = new ApiClientError('Raw backend detail', {
      code: 'TOO_MANY_REQUESTS',
      correlationId: 'correlation-id',
      retryAfterSeconds: 45,
      status: 429,
    });

    expect(getAuthErrorMessage(rateLimited, 'login')).toBe(
      'Bạn đã thử quá nhiều lần. Hãy thử lại sau 45 giây.',
    );
  });
});
