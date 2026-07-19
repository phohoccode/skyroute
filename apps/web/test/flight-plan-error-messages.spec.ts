import { describe, expect, it } from 'vitest';

import { ApiClientError } from '@web/features/auth/api/api-client';
import {
  getFlightPlanErrorMessage,
  isRouteVersionConflict,
} from '@web/features/flight-plans/errors/flight-plan-error-messages';

function error(code: string, status: number): ApiClientError {
  return new ApiClientError('Internal service message', {
    code,
    correlationId: 'test-correlation-id',
    status,
  });
}

describe('flight plan error messages', () => {
  it('maps route conflicts to an actionable message without exposing backend content', () => {
    const conflict = error('ROUTE_VERSION_CONFLICT', 409);

    expect(isRouteVersionConflict(conflict)).toBe(true);
    expect(getFlightPlanErrorMessage(conflict, 'save')).toContain('Reload the latest version');
    expect(getFlightPlanErrorMessage(conflict, 'save')).not.toContain('Internal service message');
  });

  it('maps session, network, and service failures to safe next actions', () => {
    expect(getFlightPlanErrorMessage(error('INVALID_ACCESS_TOKEN', 401), 'load')).toContain(
      'Sign in again',
    );
    expect(getFlightPlanErrorMessage(error('API_REQUEST_FAILED', 0), 'load')).toContain(
      'Network unavailable',
    );
    expect(getFlightPlanErrorMessage(error('INTERNAL_SERVER_ERROR', 500), 'save')).toContain(
      'temporarily unavailable',
    );
  });
});
