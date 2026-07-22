import { ApiClientError } from '../api/api-client';

export type AuthErrorContext = 'change-password' | 'login' | 'register';

const messages: Readonly<Record<AuthErrorContext, Readonly<Record<string, string>>>> = {
  login: {
    ACCOUNT_ARCHIVED: 'This account is archived.',
    ACCOUNT_LOCKED: 'This account is locked.',
    INVALID_CREDENTIALS: 'Email or password is incorrect.',
  },
  register: {
    EMAIL_ALREADY_EXISTS: 'An account with this email already exists.',
  },
  'change-password': {
    ACCOUNT_ARCHIVED: 'This account is archived.',
    ACCOUNT_LOCKED: 'This account is locked.',
    INVALID_ACCESS_TOKEN: 'Your session has expired. Please sign in again.',
    INVALID_CURRENT_PASSWORD: 'Your current password is incorrect.',
    PASSWORD_REUSE_NOT_ALLOWED: 'Your new password must be different from your current password.',
  },
};

export function getAuthErrorMessage(error: unknown, context: AuthErrorContext): string {
  if (!(error instanceof ApiClientError)) {
    return 'Unable to reach SkyRoute right now. Please try again.';
  }

  if (error.options.status === 0 || error.options.code.startsWith('API_')) {
    return 'Unable to reach SkyRoute right now. Please try again.';
  }

  if (error.options.status === 429 || error.options.code === 'TOO_MANY_REQUESTS') {
    const retryAfter = error.options.retryAfterSeconds;

    return retryAfter === undefined
      ? 'Too many attempts. Please wait a moment before trying again.'
      : `Too many attempts. Try again in ${retryAfter} seconds.`;
  }

  if (error.options.code === 'SERVICE_UNAVAILABLE' || error.options.status >= 500) {
    return 'SkyRoute is temporarily unavailable. Please try again shortly.';
  }

  return (
    messages[context][error.options.code] ?? 'Unable to complete this request. Please try again.'
  );
}
