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
const pageResponse = { items: [plan], page: 1, pageSize: 20, total: 1, totalPages: 1 } as const;

function renderPage(children: ReactNode = <FlightPlanListPage />) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <main>{children}</main>
    </QueryClientProvider>,
  );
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
    request.mockResolvedValue(pageResponse);
    renderPage();
    await act(async () => Promise.resolve());
    request.mockClear();

    const searchInput = screen.getByLabelText('Tìm kế hoạch bay');
    fireEvent.change(searchInput, { target: { value: 's' } });
    fireEvent.change(searchInput, { target: { value: 'sur' } });
    fireEvent.change(searchInput, { target: { value: 'survey' } });

    expect(searchInput).toHaveValue('survey');
    expect(request).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Lọc theo trạng thái'), { target: { value: 'DRAFT' } });
    await act(async () => Promise.resolve());
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenLastCalledWith(
      '/flight-plans?page=1&pageSize=20&status=DRAFT',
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
      '/flight-plans?page=1&pageSize=20&status=DRAFT&search=survey',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('renders loading, list metadata, text status, and server-side filters', async () => {
    request.mockResolvedValue(pageResponse);
    renderPage();

    expect(screen.getByRole('status', { name: 'Đang tải kế hoạch bay' })).toBeInTheDocument();
    expect((await screen.findAllByText('Survey route')).length).toBe(2);
    expect(screen.getByText('Trạng thái: Bản nháp')).toBeInTheDocument();
    expect(screen.getByText('Bản nháp', { selector: '[data-variant] span' })).toBeInTheDocument();
    expect(screen.getAllByText('Lộ trình hoàn chỉnh').length).toBe(2);
    expect(screen.getByText('Trạng thái: Bản nháp').closest('[data-variant]')).toHaveAttribute(
      'data-variant',
      'neutral',
    );
    expect(
      screen.getAllByText('Lộ trình hoàn chỉnh')[0]?.closest('[data-variant]'),
    ).toHaveAttribute('data-variant', 'success');
    expect(screen.getByText('Drone: Drone A')).toBeInTheDocument();
    expect(screen.getByText('Pin: Battery A')).toBeInTheDocument();
    expect(
      screen.getAllByRole('link', { name: 'Chỉnh sửa' }).every((link) => {
        return link.querySelector('svg')?.getAttribute('aria-hidden') === 'true';
      }),
    ).toBe(true);

    fireEvent.change(screen.getByLabelText('Tìm kế hoạch bay'), { target: { value: 'survey' } });
    fireEvent.change(screen.getByLabelText('Lọc theo trạng thái'), { target: { value: 'DRAFT' } });

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/flight-plans?page=1&pageSize=20&status=DRAFT&search=survey',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );
  });

  it('shows filtered empty and a retry action for a list failure', async () => {
    request
      .mockResolvedValueOnce(pageResponse)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
    renderPage();
    await screen.findAllByText('Survey route');

    fireEvent.change(screen.getByLabelText('Tìm kế hoạch bay'), {
      target: { value: 'missing' },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tải kế hoạch bay');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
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
      return Promise.resolve(pageResponse);
    });
    renderPage();
    await screen.findAllByText('Survey route');

    const table = screen.getByRole('table');
    const archiveButton = within(table).getByRole('button', { name: 'Lưu trữ' });
    archiveButton.focus();
    expect(archiveButton).toHaveFocus();
    fireEvent.click(archiveButton);
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Lưu trữ Survey route?');
    expect(request).not.toHaveBeenCalledWith('/flight-plans/1', { method: 'DELETE' });
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
    await waitFor(() => expect(archiveButton).toHaveFocus());

    fireEvent.click(archiveButton);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ kế hoạch bay' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/flight-plans/1', { method: 'DELETE' }),
    );
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await waitFor(
      () => expect(screen.getByRole('heading', { name: 'Kế hoạch bay' })).toHaveFocus(),
      { timeout: 3_000 },
    );

    fireEvent.click(within(screen.getByRole('table')).getByRole('button', { name: 'Sao chép' }));
    const cloningButtons = await screen.findAllByRole('button', { name: 'Đang sao chép...' });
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

  it('requests bounded pages and preserves deterministic pagination controls', async () => {
    request
      .mockResolvedValueOnce({
        items: [plan],
        page: 1,
        pageSize: 20,
        total: 21,
        totalPages: 2,
      })
      .mockResolvedValueOnce({
        items: [{ ...plan, id: '2', name: 'Second page' }],
        page: 2,
        pageSize: 20,
        total: 21,
        totalPages: 2,
      });
    renderPage();

    await screen.findAllByText('Survey route');
    expect(screen.getByText('Trang 1 trên 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp theo' }));

    expect((await screen.findAllByText('Second page')).length).toBe(2);
    expect(request).toHaveBeenLastCalledWith(
      '/flight-plans?page=2&pageSize=20',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('retains the current list while a filtered page is fetching in the background', async () => {
    let resolveFiltered: ((value: typeof pageResponse) => void) | undefined;
    request.mockResolvedValueOnce(pageResponse).mockImplementationOnce(
      () =>
        new Promise<typeof pageResponse>((resolve) => {
          resolveFiltered = resolve;
        }),
    );
    renderPage();
    await screen.findAllByText('Survey route');

    fireEvent.change(screen.getByLabelText('Lọc theo trạng thái'), { target: { value: 'DRAFT' } });
    await waitFor(() => expect(document.querySelector('[data-fetching="true"]')).not.toBeNull());
    expect(screen.getAllByText('Survey route')).toHaveLength(2);
    expect(screen.queryByRole('status', { name: 'Đang tải kế hoạch bay' })).not.toBeInTheDocument();

    resolveFiltered?.(pageResponse);
    await waitFor(() => expect(document.querySelector('[data-fetching="true"]')).toBeNull());
  });
});
