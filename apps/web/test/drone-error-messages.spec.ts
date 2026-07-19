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
    [apiError('INVALID_ACCESS_TOKEN', 401), 'Your session has ended. Sign in again to continue.'],
    [
      apiError('NOT_FOUND', 404),
      'This item is no longer available or you do not have access to it. Refresh the list and try again.',
    ],
    [
      apiError('RATE_LIMITED', 429, 30),
      'Too many requests were sent. Please try again in 30 seconds.',
    ],
    [
      apiError('SERVER_ERROR', 500),
      'The service is temporarily unavailable. Please try again shortly.',
    ],
  ])('maps safe user-facing errors without exposing backend details', (error, message) => {
    expect(getDroneErrorMessage(error, 'save')).toBe(message);
    expect(getDroneErrorMessage(error, 'save')).not.toContain('Sensitive backend detail');
  });
});
