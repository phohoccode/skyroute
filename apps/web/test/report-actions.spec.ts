import { describe, expect, it } from 'vitest';

import { getFindingActionHref } from '@web/features/flight-plans/report-actions';
import type { FlightPlanReport } from '@web/features/flight-plans/types';

const finding = {
  actionTarget: { segmentIndex: 2, waypointOrder: 3 },
  code: 'WEATHER_WIND_WARNING',
  isBlocker: false,
  location: null,
  message: 'Wind exceeds the preferred threshold.',
  recommendation: 'Adjust the route.',
  reasonCode: 'WEATHER_WIND_WARNING',
  severity: 'WARNING',
  source: 'Nhà cung cấp thời tiết',
} satisfies FlightPlanReport['findings'][number];

describe('report actions', () => {
  it('builds an in-app editor focus link from typed finding metadata', () => {
    expect(getFindingActionHref('42', finding)).toBe(
      '/flight-plans/42?focusWaypointOrder=3&focusSegmentIndex=2',
    );
  });

  it('does not create a route action when no actionable location was recorded', () => {
    expect(getFindingActionHref('42', { ...finding, actionTarget: null })).toBeNull();
  });
});
