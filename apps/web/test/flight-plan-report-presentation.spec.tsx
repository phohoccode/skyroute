import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { FlightPlanReportPage } from '@web/features/flight-plans/components/flight-plan-report-page';
import type { FlightPlanReport } from '@web/features/flight-plans/types';

const request = vi.fn();

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({ request, state: { status: 'authenticated' } }),
}));

const report: FlightPlanReport = {
  analysis: {
    completedAt: '2026-08-02T01:00:00.000Z',
    confidenceLevel: 'LOW',
    confidenceReasons: [],
    confidenceScore: 40,
    id: 'analysis-1',
    isLatestApplicable: true,
    isOutdated: false,
    ruleSetVersion: 'safety-v1',
    safetyScore: 70,
    safetyStatus: 'WARNING',
  },
  disclaimers: [
    'Safety results support planning decisions and are not a guarantee of safe or lawful flight.',
  ],
  findings: [
    {
      actionTarget: null,
      code: 'WEATHER_PRECIPITATION_ADVISORY',
      isBlocker: false,
      location: null,
      message: 'Raw provider message',
      reasonCode: 'WEATHER_PRECIPITATION_ADVISORY',
      recommendation: 'Raw provider recommendation',
      severity: 'WARNING',
      source: 'OPEN_METEO',
    },
  ],
  plan: {
    batteryName: 'Pin chính',
    id: 'plan-1',
    name: 'Khảo sát bờ sông',
    readyAt: null,
    routeVersion: 2,
    scheduledAt: '2026-08-03T01:00:00.000Z',
    status: 'ANALYZED',
    userDroneName: 'Drone khảo sát',
  },
  providers: [
    {
      expiresAt: null,
      fetchedAt: '2026-08-02T01:00:00.000Z',
      forecastAt: '2026-08-03T01:00:00.000Z',
      freshnessStatus: 'STALE',
      name: 'OPEN_METEO',
      type: 'WEATHER',
      version: 'v1',
    },
  ],
  readyEligibility: {
    eligible: false,
    reasons: ['SAFETY_CONFIDENCE_TOO_LOW', 'PROVIDER_DATA_STALE'],
  },
};

describe('flight-plan report internal-code presentation', () => {
  it('renders user-safe Vietnamese copy instead of raw finding and readiness codes', async () => {
    request.mockResolvedValueOnce(report);
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <FlightPlanReportPage planId="plan-1" />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Khảo sát bờ sông' })).toBeInTheDocument();
    expect(screen.getByText('Dự báo có mưa gần mẫu lộ trình này.')).toBeInTheDocument();
    expect(screen.getByText('Mức tin cậy của phân tích còn thấp.')).toBeInTheDocument();
    expect(screen.getByText('Một số dữ liệu đầu vào cần được cập nhật.')).toBeInTheDocument();
    expect(screen.getAllByText('Open-Meteo').length).toBeGreaterThan(0);

    for (const raw of [
      'WEATHER_PRECIPITATION_ADVISORY',
      'SAFETY_CONFIDENCE_TOO_LOW',
      'PROVIDER_DATA_STALE',
      'OPEN_METEO',
      'Raw provider message',
      'Raw provider recommendation',
    ]) {
      expect(screen.queryByText(raw)).not.toBeInTheDocument();
    }
  });
});
