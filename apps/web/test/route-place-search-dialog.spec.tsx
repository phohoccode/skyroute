import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RoutePlaceSearchDialog } from '@web/features/flight-plans/components/route-place-search-dialog';
import { ApiClientError } from '@web/features/auth/api/api-client';

const authHarness = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({ request: authHarness.request }),
}));

const result = {
  country: 'Việt Nam',
  district: 'Quận 1',
  displayName: 'Chợ Bến Thành, Quận 1, Thành phố Hồ Chí Minh, Việt Nam',
  id: 'maptiler:poi.ben-thanh',
  latitude: 10.7725,
  locality: 'Thành phố Hồ Chí Minh',
  longitude: 106.6983,
  name: 'Chợ Bến Thành',
  region: 'Đông Nam Bộ',
  type: 'poi',
} as const;

function renderDialog(onSelect = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    onSelect,
    ...render(
      <QueryClientProvider client={client}>
        <RoutePlaceSearchDialog
          disabled={false}
          onSelect={onSelect}
          proximity={{ latitude: 10.77, longitude: 106.7 }}
        />
      </QueryClientProvider>,
    ),
  };
}

async function search(value: string): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Tìm địa điểm' }));
  fireEvent.change(screen.getByRole('combobox'), { target: { value } });
  await act(async () => new Promise((resolve) => setTimeout(resolve, 330)));
}

describe('RoutePlaceSearchDialog', () => {
  beforeEach(() => authHarness.request.mockReset());

  it('requires three characters and debounces a single authenticated request', async () => {
    authHarness.request.mockResolvedValue({ attributions: [], items: [] });
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Tìm địa điểm' }));
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'Đà' } });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 330)));
    expect(authHarness.request).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'Đà Nẵng' } });
    fireEvent.change(input, { target: { value: 'Đà Nẵng city' } });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 330)));
    await waitFor(() => expect(authHarness.request).toHaveBeenCalledOnce());
    expect(authHarness.request.mock.calls[0]?.[0]).toContain('q=%C4%90%C3%A0+N%E1%BA%B5ng+city');
  });

  it('freezes proximity for an open search session so map movement does not refetch', async () => {
    authHarness.request.mockResolvedValue({ attributions: [], items: [result] });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(
      <QueryClientProvider client={client}>
        <RoutePlaceSearchDialog
          disabled={false}
          onSelect={vi.fn()}
          proximity={{ latitude: 10.77, longitude: 106.7 }}
        />
      </QueryClientProvider>,
    );
    await search('công viên');
    await waitFor(() => expect(authHarness.request).toHaveBeenCalledOnce());

    view.rerender(
      <QueryClientProvider client={client}>
        <RoutePlaceSearchDialog
          disabled={false}
          onSelect={vi.fn()}
          proximity={{ latitude: 21.03, longitude: 105.83 }}
        />
      </QueryClientProvider>,
    );
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(authHarness.request).toHaveBeenCalledOnce();
    expect(authHarness.request.mock.calls[0]?.[0]).toContain('lat=10.77&lng=106.7');
  });

  it('supports keyboard selection and closes back to the trigger', async () => {
    authHarness.request.mockResolvedValue({
      attributions: [
        { label: 'MapTiler', url: 'https://www.maptiler.com/copyright/' },
        { label: 'OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' },
      ],
      items: [result, { ...result, id: 'maptiler:second', name: 'Chợ Tân Định' }],
    });
    const { onSelect } = renderDialog();
    await search('Chợ thành phố');
    const dialog = await screen.findByRole('dialog', { name: 'Tìm địa điểm trên bản đồ' });
    await within(dialog).findByText('Chợ Bến Thành');
    fireEvent.keyDown(within(dialog).getByRole('combobox'), { key: 'ArrowDown' });
    fireEvent.keyDown(within(dialog).getByRole('combobox'), { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ name: 'Chợ Tân Định' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: 'Tìm địa điểm' })).toHaveFocus();
  });

  it('shows empty, safe rate-limit and retry states without raw backend errors', async () => {
    authHarness.request.mockResolvedValueOnce({ attributions: [], items: [] });
    const view = renderDialog();
    await search('Không tồn tại');
    expect(await screen.findByText('Không tìm thấy địa điểm phù hợp.')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    authHarness.request.mockRejectedValueOnce(
      new ApiClientError('provider_secret=raw', {
        code: 'GEOCODING_RATE_LIMITED',
        correlationId: 'correlation-1',
        retryAfterSeconds: 12,
        status: 429,
      }),
    );
    view.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <RoutePlaceSearchDialog disabled={false} onSelect={view.onSelect} proximity={null} />
      </QueryClientProvider>,
    );
    await search('Địa điểm lỗi');
    expect(
      await screen.findByText('Bạn đã tìm kiếm quá nhanh. Hãy thử lại sau 12 giây.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/provider_secret/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  it('keeps the query and dialog open while a single retry recovers from a 503', async () => {
    authHarness.request
      .mockRejectedValueOnce(
        new ApiClientError('Place search is temporarily unavailable', {
          code: 'GEOCODING_UNAVAILABLE',
          correlationId: 'geocoding-503',
          status: 503,
        }),
      )
      .mockRejectedValueOnce(
        new ApiClientError('Place search is temporarily unavailable', {
          code: 'GEOCODING_UNAVAILABLE',
          correlationId: 'geocoding-503-retry',
          status: 503,
        }),
      )
      .mockResolvedValueOnce({ attributions: [], items: [result] });
    renderDialog();
    await search('Bãi Sau');
    expect(
      await screen.findByText('Chưa thể tìm địa điểm lúc này. Hãy thử lại.', undefined, {
        timeout: 2_500,
      }),
    ).toBeInTheDocument();
    const input = screen.getByRole('combobox');
    expect(input).toHaveValue('Bãi Sau');
    const retry = screen.getByRole('button', { name: 'Thử lại' });
    fireEvent.click(retry);
    fireEvent.click(retry);
    expect(await screen.findByText('Chợ Bến Thành')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Tìm địa điểm trên bản đồ' })).toBeInTheDocument();
    expect(input).toHaveValue('Bãi Sau');
    expect(authHarness.request).toHaveBeenCalledTimes(3);
  });

  it('does not let an older response overwrite results for the current query', async () => {
    let resolveOld: ((value: unknown) => void) | undefined;
    authHarness.request.mockImplementation((path: unknown) => {
      if (typeof path !== 'string') return Promise.resolve({ attributions: [], items: [] });
      if (path.includes('q=B%C3%A3i+Sau')) {
        return new Promise((resolve) => {
          resolveOld = resolve;
        });
      }
      return Promise.resolve({
        attributions: [],
        items: [{ ...result, id: 'maptiler:vung-tau', name: 'Vũng Tàu' }],
      });
    });
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Tìm địa điểm' }));
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'Bãi Sau' } });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 330)));
    await waitFor(() => expect(authHarness.request).toHaveBeenCalledTimes(1));
    fireEvent.change(input, { target: { value: 'Vũng Tàu' } });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 330)));
    expect(await screen.findByText('Vũng Tàu')).toBeInTheDocument();
    resolveOld?.({ attributions: [], items: [result] });
    await act(async () => Promise.resolve());
    expect(screen.queryByText('Chợ Bến Thành')).toBeNull();
    expect(input).toHaveValue('Vũng Tàu');
  });

  it('renders structured context and provider attribution links', async () => {
    authHarness.request.mockResolvedValue({
      attributions: [
        { label: 'MapTiler', url: 'https://www.maptiler.com/copyright/' },
        { label: 'OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' },
      ],
      items: [result],
    });
    renderDialog();
    await search('Chợ Bến Thành');
    expect(
      await screen.findByText('Quận 1 · Thành phố Hồ Chí Minh · Đông Nam Bộ · Việt Nam'),
    ).toBeInTheDocument();
    expect(screen.getByRole('listbox')).toHaveClass('overflow-y-auto');
    expect(screen.getByRole('option')).toHaveClass('min-h-12');
    expect(screen.getByRole('link', { name: 'MapTiler' })).toHaveAttribute(
      'href',
      'https://www.maptiler.com/copyright/',
    );
  });
});
