import { describe, expect, it } from 'vitest';

import { ApiClientError } from '@web/features/auth/api/api-client';
import { shouldRetryQuery } from '@web/components/providers/query-provider';
import {
  getErrorReference,
  normalizeUiError,
  sanitizeErrorReference,
} from '@web/features/errors/normalize-ui-error';

function apiError(status: number, code = 'TEST_ERROR', correlationId: string | null = 'request-1') {
  return new ApiClientError('raw backend message', { code, correlationId, status });
}

describe('UI error normalization', () => {
  it.each([
    [401, 'UNAUTHENTICATED'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [409, 'CONFLICT'],
    [400, 'VALIDATION'],
    [422, 'VALIDATION'],
    [429, 'SERVER'],
    [500, 'SERVER'],
  ] as const)('maps API status %i to %s', (status, category) => {
    expect(normalizeUiError(apiError(status))).toMatchObject({ category, status });
  });

  it('maps network and unknown failures without inspecting their messages', () => {
    expect(normalizeUiError(new TypeError('Failed to fetch')).category).toBe('NETWORK');
    expect(normalizeUiError(new Error('database password leaked')).category).toBe('UNKNOWN');
  });

  it('preserves safe metadata and sanitizes or removes unsafe references', () => {
    expect(normalizeUiError(apiError(500, 'SERVER_ERROR', ' req/<script>-1 '))).toMatchObject({
      code: 'SERVER_ERROR',
      referenceId: 'reqscript-1',
    });
    expect(sanitizeErrorReference(' !@#$ ')).toBeNull();
    expect(getErrorReference({ digest: 'next:digest_123' })).toBe('next:digest_123');
    expect(normalizeUiError(apiError(404, 'NOT_FOUND', null)).referenceId).toBeNull();
  });

  it('never retries deterministic authorization, not-found, conflict, or validation failures', () => {
    expect(shouldRetryQuery(0, apiError(403))).toBe(false);
    expect(shouldRetryQuery(0, apiError(404))).toBe(false);
    expect(shouldRetryQuery(0, apiError(409))).toBe(false);
    expect(shouldRetryQuery(0, apiError(422))).toBe(false);
    expect(shouldRetryQuery(0, apiError(500))).toBe(true);
    expect(shouldRetryQuery(2, apiError(500))).toBe(false);
  });
});
