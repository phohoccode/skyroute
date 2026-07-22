import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FlightPlanListPage } from '@web/features/flight-plans/components/flight-plan-list-page';
import type { FlightPlanListItem } from '@web/features/flight-plans/types';

const request = vi.fn();

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({ request }),
}));

const plan: FlightPlanListItem = {
  archived: false,
  batteryId: '11',
  batteryName: 'Battery A',
  createdAt: '2026-07-19T00:00:00.000Z',
  id: '1',
  name: 'Survey route',
  reservePercent: '20.00',
  routeComplete: true,
  routeVersion: 1,
  scheduledAt: '2030-01-01T10:00:00.000Z',
  status: 'DRAFT',
  updatedAt: '2026-07-19T00:00:00.000Z',
  userDroneId: '10',
  userDroneName: 'Drone A',
};

function renderPage(children: ReactNode = <FlightPlanListPage />) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{children}</QueryClientProvider>);
}

describe('FlightPlanListPage', () => {
  beforeEach(() => {
    request.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('debounces text search while applying status filters immediately', async () => {
    vi.useFakeTimers();
    request.mockResolvedValue([plan]);
    renderPage();
    await act(async () => Promise.resolve());
    request.mockClear();

    const searchInput = screen.getByLabelText('Search flight plans');
    fireEvent.change(searchInput, { target: { value: 's' } });
    fireEvent.change(searchInput, { target: { value: 'sur' } });
    fireEvent.change(searchInput, { target: { value: 'survey' } });

    expect(searchInput).toHaveValue('survey');
    expect(request).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'DRAFT' } });
    await act(async () => Promise.resolve());
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenLastCalledWith(
      '/flight-plans?status=DRAFT',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    request.mockClear();
    act(() => vi.advanceTimersByTime(299));
    expect(request).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(1);
      await Promise.resolve();
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenLastCalledWith(
      '/flight-plans?status=DRAFT&search=survey',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('renders loading, list metadata, text status, and server-side filters', async () => {
    request.mockResolvedValue([plan]);
    renderPage();

    expect(screen.getByRole('status', { name: 'Loading flight plans' })).toBeInTheDocument();
    expect((await screen.findAllByText('Survey route')).length).toBe(2);
    expect(screen.getAllByText('Status: Draft').length).toBe(2);
    expect(screen.getAllByText('Route complete').length).toBe(2);
    expect(screen.getByText('Drone: Drone A')).toBeInTheDocument();
    expect(screen.getByText('Battery: Battery A')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search flight plans'), { target: { value: 'survey' } });
    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'DRAFT' } });

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/flight-plans?status=DRAFT&search=survey',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );
  });

  it('shows filtered empty and a retry action for a list failure', async () => {
    request
      .mockResolvedValueOnce([plan])
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([]);
    renderPage();
    await screen.findAllByText('Survey route');

    fireEvent.change(screen.getByLabelText('Search flight plans'), {
      target: { value: 'missing' },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load flight plans');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  });

  it('requires archive confirmation and prevents duplicate clone submits while pending', async () => {
    let resolveClone: ((value: FlightPlanListItem) => void) | undefined;
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/flight-plans/1/clone') {
        return new Promise<FlightPlanListItem>((resolve) => {
          resolveClone = resolve;
        });
      }
      if (path === '/flight-plans/1' && init?.method === 'DELETE') return Promise.resolve(plan);
      return Promise.resolve([plan]);
    });
    renderPage();
    await screen.findAllByText('Survey route');

    const table = screen.getByRole('table');
    fireEvent.click(within(table).getByRole('button', { name: 'Archive' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Archive Survey route?');
    expect(request).not.toHaveBeenCalledWith('/flight-plans/1', { method: 'DELETE' });
    fireEvent.click(screen.getByRole('button', { name: 'Archive flight plan' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/flight-plans/1', { method: 'DELETE' }),
    );
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());

    fireEvent.click(within(screen.getByRole('table')).getByRole('button', { name: 'Clone' }));
    const cloningButtons = await screen.findAllByRole('button', { name: 'Cloning...' });
    expect(cloningButtons).toHaveLength(2);
    expect(cloningButtons.every((button) => button.hasAttribute('disabled'))).toBe(true);
    fireEvent.click(cloningButtons[0]!);
    await waitFor(() =>
      expect(request.mock.calls.filter(([path]) => path === '/flight-plans/1/clone')).toHaveLength(
        1,
      ),
    );
    resolveClone?.(plan);
  });
});
