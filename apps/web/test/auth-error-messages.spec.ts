import { describe, expect, it } from 'vitest';

import { ApiClientError } from '@web/features/auth/api/api-client';
import {
  getAuthErrorMessage,
  getAuthFieldError,
} from '@web/features/auth/errors/auth-error-messages';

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
      'Không thể hoàn tất yêu cầu. Hãy thử lại.',
    );
    expect(getAuthErrorMessage(unavailable, 'login')).toBe(
      'Hiện không thể kết nối với SkyRoute. Hãy thử lại.',
    );
    expect(getAuthErrorMessage(new Error('network failure'), 'login')).toBe(
      'Hiện không thể kết nối với SkyRoute. Hãy thử lại.',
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

  it('maps known and structured validation errors only to fields allowed by the form', () => {
    const duplicateEmail = new ApiClientError('Raw duplicate detail', {
      code: 'EMAIL_ALREADY_EXISTS',
      correlationId: 'correlation-id',
      status: 409,
    });
    const structured = new ApiClientError('Raw validation detail', {
      code: 'VALIDATION_ERROR',
      correlationId: 'correlation-id',
      fieldErrors: [
        { code: 'INVALID_VALUE', path: 'internalOnly' },
        { code: 'INVALID_EMAIL', path: 'email' },
      ],
      status: 400,
    });

    expect(getAuthFieldError(duplicateEmail, 'register')).toEqual({
      field: 'email',
      message: 'Đã có tài khoản sử dụng email này.',
    });
    expect(getAuthFieldError(structured, 'register')).toEqual({
      field: 'email',
      message: 'Hãy nhập địa chỉ email hợp lệ.',
    });
    expect(getAuthFieldError(structured, 'change-password')).toBeNull();
  });

  it('maps password domain errors to the field the user can correct', () => {
    const currentPassword = new ApiClientError('Raw backend detail', {
      code: 'INVALID_CURRENT_PASSWORD',
      correlationId: null,
      status: 400,
    });
    const reusedPassword = new ApiClientError('Raw backend detail', {
      code: 'PASSWORD_REUSE_NOT_ALLOWED',
      correlationId: null,
      status: 400,
    });

    expect(getAuthFieldError(currentPassword, 'change-password')?.field).toBe('currentPassword');
    expect(getAuthFieldError(reusedPassword, 'change-password')?.field).toBe('newPassword');
  });
});
