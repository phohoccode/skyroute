import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DashboardPage } from '@web/features/dashboard/components/dashboard-page';
import type { DashboardResponse } from '@web/features/dashboard/types';

const request = vi.fn();
vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({ request }),
}));

const dashboard: DashboardResponse = {
  alerts: [
    {
      basis: 'route version changed',
      code: 'ANALYSIS_INPUT_STALE',
      cta: { href: '/flight-plans/10', label: 'Open flight plan' },
      description: 'The route changed after analysis.',
      dismissible: false,
      generatedAt: '2026-07-22T04:00:00.000Z',
      relatedEntity: { id: '10', type: 'FLIGHT_PLAN' },
      severity: 'WARNING',
      title: 'Plan changed after analysis',
    },
    {
      basis: '2 blockers',
      code: 'BLOCKING_FINDINGS',
      cta: { href: '/flight-plans/10/report', label: 'View report' },
      description: 'Blocking findings must be reviewed.',
      dismissible: false,
      generatedAt: '2026-07-22T04:00:00.000Z',
      relatedEntity: { id: '10', type: 'FLIGHT_PLAN' },
      severity: 'BLOCKING',
      title: 'Blocking findings require review',
    },
  ],
  currentUser: { displayName: 'SkyRoute Pilot', id: '1', role: 'USER' },
  droneSummary: {
    activeBatteryCount: 1,
    activeDroneCount: 1,
    customConfigurationCount: 0,
    dronesMissingBatteryCount: 0,
    lowHealthBatteryCount: 0,
    recentDrones: [
      {
        activeBatteryCount: 1,
        configurationLabel: 'DJI Mini 4 Pro',
        displayName: 'Survey drone',
        id: '5',
        source: 'STANDARD',
      },
    ],
    standardConfigurationCount: 1,
  },
  generatedAt: '2026-07-22T04:00:00.000Z',
  policyVersion: 'dashboard-alert-policy-v1',
  quickActions: [
    {
      code: 'CREATE_FLIGHT_PLAN',
      enabled: true,
      href: '/flight-plans/new',
      label: 'Tạo kế hoạch bay',
      reason: null,
    },
    { code: 'ADD_DRONE', enabled: true, href: '/drones', label: 'Thêm drone', reason: null },
  ],
  recentPlans: [
    {
      action: { href: '/flight-plans/10/report', label: 'Review findings' },
      analysis: {
        blockerCount: 2,
        failureCode: null,
        id: '20',
        progressPercent: 100,
        safetyStatus: 'BLOCKED',
        status: 'COMPLETED',
      },
      dataState: 'STALE_INPUT',
      id: '10',
      name: 'Harbor inspection',
      scheduledAt: '2026-07-23T04:00:00.000Z',
      selectedDrone: { displayName: 'Survey drone', id: '5' },
      status: 'ANALYZED',
      updatedAt: '2026-07-22T03:00:00.000Z',
    },
  ],
};

function renderDashboard(children: ReactNode = <DashboardPage />) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{children}</QueryClientProvider>);
}

describe('DashboardPage', () => {
  beforeEach(() => request.mockReset());

  it('renders loading, actionable alerts, recent plans, summaries, and accessible status text', async () => {
    let resolve: ((value: DashboardResponse) => void) | undefined;
    request.mockReturnValue(
      new Promise<DashboardResponse>((done) => {
        resolve = done;
      }),
    );
    renderDashboard();

    expect(screen.getByRole('status', { name: 'Đang tải trang tổng quan' })).toBeInTheDocument();
    resolve?.(dashboard);

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('SkyRoute Pilot');
    expect(screen.getByText('Cảnh báo')).toBeInTheDocument();
    expect(screen.getByText('Chặn')).toBeInTheDocument();
    expect(screen.getByText('Chặn').closest('[data-variant]')).toHaveAttribute(
      'data-variant',
      'critical',
    );
    expect(screen.getByRole('link', { name: 'Tạo kế hoạch bay' })).toHaveAttribute(
      'href',
      '/flight-plans/new',
    );
    const allPlansLink = screen.getByRole('link', { name: 'Xem tất cả' });
    expect(allPlansLink).toHaveAttribute('href', '/flight-plans');
    expect(allPlansLink.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    const plans = screen.getByRole('table');
    expect(within(plans).getByText('Harbor inspection')).toBeInTheDocument();
    expect(within(plans).getByText('Dữ liệu đầu vào đã cũ')).toBeInTheDocument();
    expect(screen.getAllByText('Survey drone')).toHaveLength(2);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('shows a prerequisite-first empty state and does not link a disabled action', async () => {
    request.mockResolvedValue({
      ...dashboard,
      alerts: [],
      droneSummary: {
        ...dashboard.droneSummary,
        activeBatteryCount: 0,
        activeDroneCount: 0,
        recentDrones: [],
      },
      quickActions: [
        {
          code: 'CREATE_FLIGHT_PLAN',
          enabled: false,
          href: '/flight-plans/new',
          label: 'Tạo kế hoạch bay',
          reason: 'Add an active drone and battery first.',
        },
      ],
      recentPlans: [],
    });
    renderDashboard();

    expect(await screen.findByText('Chưa có kế hoạch bay')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Thêm drone đầu tiên' })).toHaveAttribute(
      'href',
      '/drones',
    );
    expect(screen.queryByRole('link', { name: 'Tạo kế hoạch bay' })).not.toBeInTheDocument();
    expect(screen.getByText('Hãy thêm drone và pin đang hoạt động trước.')).toBeInTheDocument();
  });

  it('shows an honest error and retries without displaying stale placeholder data', async () => {
    request.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(dashboard);
    renderDashboard();

    expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tải tổng quan');
    expect(screen.queryByText('Harbor inspection')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(screen.getByText('Harbor inspection')).toBeInTheDocument());
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('supports an explicit refresh without polling', async () => {
    request.mockResolvedValue(dashboard);
    renderDashboard();
    await screen.findByText('Harbor inspection');

    fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  });
});
