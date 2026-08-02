import { describe, expect, it } from 'vitest';

import { getAnalysisEligibility } from '@web/features/flight-plans/analysis-eligibility';

const completeRoute = [
  { latitude: 0, longitude: 0, type: 'HOME' as const },
  { latitude: 10, longitude: 106, type: 'WAYPOINT' as const },
];

function eligibility(overrides: Partial<Parameters<typeof getAnalysisEligibility>[0]> = {}) {
  return getAnalysisEligibility({
    flightPlanId: 'plan-1',
    isRouteDirty: false,
    isSaving: false,
    routeComplete: true,
    routeVersion: 4,
    waypoints: completeRoute,
    ...overrides,
  });
}

describe('analysis eligibility', () => {
  it('accepts a complete canonical saved route and retains its version', () => {
    expect(eligibility()).toEqual({
      eligible: true,
      flightPlanId: 'plan-1',
      routeVersion: 4,
      status: 'ELIGIBLE',
    });
  });

  it.each([
    ['SAVING', { isSaving: true }],
    ['NOT_PERSISTED', { flightPlanId: undefined }],
    ['UNSAVED_CHANGES', { isRouteDirty: true }],
    [
      'INVALID_ROUTE',
      { waypoints: [{ ...completeRoute[0], latitude: Number.NaN }, completeRoute[1]] },
    ],
    ['MISSING_HOME', { waypoints: [completeRoute[1]] }],
    ['MISSING_WAYPOINT', { waypoints: [completeRoute[0]] }],
    ['INVALID_ROUTE', { routeComplete: false }],
    ['ROUTE_VERSION_MISMATCH', { routeVersion: undefined }],
  ] as const)('reports %s instead of collapsing all failures', (reason, overrides) => {
    expect(eligibility(overrides)).toMatchObject({ eligible: false, reason });
  });
});
