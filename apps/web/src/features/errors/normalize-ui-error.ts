import { ApiClientError } from '@web/features/auth/api/api-client';

import type { NormalizedUiError, UiErrorCategory } from './types';

const safeReferencePattern = /[^a-zA-Z0-9._:-]/g;

export function sanitizeErrorReference(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const sanitized = value.trim().replace(safeReferencePattern, '').slice(0, 128);
  return sanitized.length > 0 ? sanitized : null;
}

function categoryForStatus(status: number): UiErrorCategory {
  if (status === 401) return 'UNAUTHENTICATED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 400 || status === 422) return 'VALIDATION';
  if (status === 0) return 'NETWORK';
  if (status === 429 || status >= 500) return 'SERVER';
  return 'UNKNOWN';
}

export function normalizeUiError(error: unknown): NormalizedUiError {
  if (error instanceof ApiClientError) {
    return {
      category: categoryForStatus(error.options.status),
      code: error.options.code,
      referenceId: sanitizeErrorReference(error.options.correlationId),
      ...(error.options.retryAfterSeconds === undefined
        ? {}
        : { retryAfterSeconds: error.options.retryAfterSeconds }),
      status: error.options.status,
    };
  }

  if (error instanceof TypeError) {
    return {
      category: 'NETWORK',
      code: 'NETWORK_UNAVAILABLE',
      referenceId: null,
      status: null,
    };
  }

  return {
    category: 'UNKNOWN',
    code: 'UNEXPECTED_ERROR',
    referenceId: null,
    status: null,
  };
}

export function getErrorReference(error: unknown): string | null {
  if (error instanceof ApiClientError) {
    return sanitizeErrorReference(error.options.correlationId);
  }

  if (typeof error === 'object' && error !== null && 'digest' in error) {
    return sanitizeErrorReference(error.digest);
  }

  return null;
}
