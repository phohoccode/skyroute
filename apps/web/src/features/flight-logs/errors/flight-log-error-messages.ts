import { ApiClientError } from '@web/features/auth/api/api-client';

export type FlightLogAction = 'confirm' | 'create' | 'load' | 'mark-invalid' | 'upload';

export function getFlightLogErrorMessage(error: unknown, action: FlightLogAction): string {
  if (error instanceof ApiClientError) {
    switch (error.options.code) {
      case 'INVALID_ACCESS_TOKEN':
      case 'UNAUTHORIZED':
        return 'Your session has expired. Sign in again to continue.';
      case 'FLIGHT_LOG_NOT_FOUND':
        return 'This Flight Log is not available.';
      case 'FLIGHT_LOG_CONFIRMATION_INCOMPLETE':
        return 'This Flight Log still needs processing or required actual-flight data before confirmation.';
      case 'FLIGHT_LOG_STATUS_TRANSITION_INVALID':
        return 'This quality action is not available for the current Flight Log state.';
      case 'FLIGHT_LOG_CSV_VALIDATION_FAILED':
        return 'The CSV file could not be validated. Review the listed requirements and try again.';
      case 'FLIGHT_LOG_PROCESSING_ENQUEUE_FAILED':
        return 'The CSV was accepted but processing is temporarily unavailable. Try again later.';
      case 'FLIGHT_LOG_SOURCE_STORAGE_FAILED':
      case 'FLIGHT_LOG_SOURCE_INTEGRITY_FAILED':
        return 'The CSV file could not be stored safely. Try the upload again.';
      default:
        if (error.options.status === 0)
          return 'Network unavailable. Check your connection and try again.';
        if (error.options.status >= 500)
          return 'SkyRoute is temporarily unavailable. Try again shortly.';
    }
  }
  const labels: Record<FlightLogAction, string> = {
    confirm: 'confirm this Flight Log',
    create: 'create the manual Flight Log',
    load: 'load Flight Logs',
    'mark-invalid': 'mark this Flight Log invalid',
    upload: 'upload the CSV file',
  };
  return `We could not ${labels[action]}. Try again.`;
}
