import { ApiClientError } from '@web/features/auth/api/api-client';

type DroneAction = 'archive' | 'load' | 'save';

function retryAfterMessage(retryAfterSeconds: number | undefined): string {
  return retryAfterSeconds === undefined
    ? 'Too many requests were sent. Please wait a moment and try again.'
    : `Too many requests were sent. Please try again in ${retryAfterSeconds} seconds.`;
}

export function getDroneErrorMessage(error: unknown, action: DroneAction): string {
  if (!(error instanceof ApiClientError)) {
    return 'The network is unavailable. Check your connection and try again.';
  }

  if (error.options.status === 401 || error.options.code === 'INVALID_ACCESS_TOKEN') {
    return 'Your session has ended. Sign in again to continue.';
  }

  if (error.options.status === 429) {
    return retryAfterMessage(error.options.retryAfterSeconds);
  }

  if (error.options.status === 404) {
    return 'This item is no longer available or you do not have access to it. Refresh the list and try again.';
  }

  if (error.options.status === 409) {
    return 'This change conflicts with the current data. Refresh the list and try again.';
  }

  if (error.options.status >= 500) {
    return 'The service is temporarily unavailable. Please try again shortly.';
  }

  if (error.options.code === 'API_NOT_CONFIGURED') {
    return 'The API endpoint is not configured for this environment.';
  }

  return action === 'load'
    ? 'The list could not be loaded. Try again.'
    : action === 'archive'
      ? 'The item could not be archived. Try again.'
      : 'The changes could not be saved. Review the form and try again.';
}
