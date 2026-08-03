import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminRestrictedZoneDetailPage } from '@web/features/admin/components/admin-restricted-zone-detail-page';
import { AdminRestrictedZonesPage } from '@web/features/admin/components/admin-restricted-zones-page';

const request = vi.fn();
vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({
    request,
    state: {
      status: 'authenticated',
      user: { id: '99', displayName: 'Admin', email: 'admin@example.test', role: 'ADMIN' },
    },
  }),
}));

vi.mock('@web/features/flight-plans/components/maplibre-loader', () => ({
  loadMapLibre: () => Promise.reject(new Error('Map unavailable in jsdom')),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: vi.fn(), replace: vi.fn() }),
}));

const geometry = {
  type: 'MultiPolygon' as const,
  coordinates: [
    [
      [
        [106.6, 10.7],
        [106.7, 10.7],
        [106.7, 10.8],
        [106.6, 10.7],
      ],
    ],
  ],
};
const summary = {
  areaSquareMeters: 100,
  bbox: [106.6, 10.7, 106.7, 10.8] as const,
  centroid: [106.65, 10.75] as const,
  geometryHash: 'a'.repeat(64),
  polygonCount: 1,
  ringCount: 1,
  srid: 4326 as const,
  type: 'MultiPolygon' as const,
  validatorVersion: 'm12-v1',
  vertexCount: 4,
};
const zone = {
  id: '41',
  name: 'Airport perimeter',
  code: 'SGN-001',
  version: 1,
  description: null,
  restrictionType: 'PROHIBITED' as const,
  severity: 'CRITICAL' as const,
  source: 'Civil aviation authority',
  sourceReference: null,
  effectiveFrom: '2026-01-01T00:00:00.000Z',
  effectiveTo: null,
  altitudeFloorM: null,
  altitudeCeilingM: 120,
  status: 'ACTIVE' as const,
  geometry,
  geometryHash: summary.geometryHash,
  geometrySummary: summary,
  metadataVersion: 'v1',
  rowVersion: 1,
  publishedAt: '2026-01-01T00:00:00.000Z',
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function renderPage(children: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return {
    client,
    ...render(<QueryClientProvider client={client}>{children}</QueryClientProvider>),
  };
}

describe('Admin restricted zone management', () => {
  beforeEach(() => request.mockReset());

  it('renders server-side list filters, lifecycle text and no full geometry in list request', async () => {
    request.mockImplementation((path?: string) => {
      if (typeof path === 'string' && path.startsWith('/admin/restricted-zones?'))
        return Promise.resolve({
          items: [{ ...zone, geometry: undefined }],
          page: 1,
          pageSize: 25,
          total: 1,
        });
      if (path === undefined)
        return Promise.resolve({ items: [], page: 1, pageSize: 25, total: 0 });
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<AdminRestrictedZonesPage />);
    expect((await screen.findAllByText('Airport perimeter')).length).toBe(2);
    expect(screen.getByRole('columnheader', { name: 'Hình học' })).toBeInTheDocument();
    expect(screen.getAllByText('Đang hoạt động').length).toBeGreaterThan(0);
    expect(
      screen
        .getAllByText('Cấm bay')
        .find((item) => item.closest('[data-variant]'))
        ?.closest('[data-variant]'),
    ).toHaveAttribute('data-variant', 'critical');
    expect(
      screen
        .getAllByText('Nghiêm trọng')
        .find((item) => item.closest('[data-variant]'))
        ?.closest('[data-variant]'),
    ).toHaveAttribute('data-variant', 'critical');
    fireEvent.change(screen.getByLabelText('Lọc theo vòng đời'), { target: { value: 'ACTIVE' } });
    await waitFor(() =>
      expect(request.mock.calls.some(([path]) => String(path).includes('status=ACTIVE'))).toBe(
        true,
      ),
    );
    expect(
      request.mock.calls.every(
        ([, init]) =>
          init === undefined || (init.method === undefined && init.signal instanceof AbortSignal),
      ),
    ).toBe(true);
  });

  it('archives only after confirmation and keeps active geometry read-only', async () => {
    request.mockImplementation((path?: string, init?: RequestInit) => {
      if (path === '/admin/restricted-zones/41' && init?.method === undefined)
        return Promise.resolve(zone);
      if (typeof path === 'string' && path.endsWith('/actions/archive') && init?.method === 'POST')
        return Promise.resolve({
          ...zone,
          status: 'ARCHIVED',
          archivedAt: '2026-07-22T00:00:00.000Z',
        });
      if (path === undefined) return Promise.resolve(zone);
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    const { client } = renderPage(<AdminRestrictedZoneDetailPage zoneId="41" />);
    const invalidateQueries = vi.spyOn(client, 'invalidateQueries');
    expect(
      await screen.findByText(/đang được dùng trên bản đồ và trong phân tích/i),
    ).toBeInTheDocument();
    expect(await screen.findByText(/không thể chỉnh sửa/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lưu bản nháp' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ' }));
    expect(request.mock.calls.some(([path]) => String(path).endsWith('/actions/archive'))).toBe(
      false,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ khu vực' }));
    await waitFor(() =>
      expect(request.mock.calls.some(([path]) => String(path).endsWith('/actions/archive'))).toBe(
        true,
      ),
    );
    await waitFor(() =>
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['restricted-zone-map'] }),
    );
  });

  it.each([
    {
      expected: /Bản nháp này chưa xuất hiện trên bản đồ hoặc trong phân tích/i,
      status: 'DRAFT' as const,
      times: {},
    },
    {
      expected: /sẽ được dùng cho chuyến bay dự kiến từ/i,
      status: 'ACTIVE' as const,
      times: { effectiveFrom: '2099-01-01T00:00:00.000Z' },
    },
    {
      expected: /khoảng hiệu lực đã kết thúc/i,
      status: 'ACTIVE' as const,
      times: {
        effectiveFrom: '2020-01-01T00:00:00.000Z',
        effectiveTo: '2020-01-02T00:00:00.000Z',
      },
    },
    {
      expected: /đã được lưu trữ và không còn được dùng/i,
      status: 'ARCHIVED' as const,
      times: {},
    },
  ])('explains $status consumption lifecycle without relying on the badge', async (fixture) => {
    request.mockResolvedValue({ ...zone, ...fixture.times, status: fixture.status });

    renderPage(<AdminRestrictedZoneDetailPage zoneId="41" />);

    expect(await screen.findByText(fixture.expected)).toBeInTheDocument();
  });

  it('reuses contextual help for the specialized geometry workflow', async () => {
    request.mockResolvedValue(zone);
    renderPage(<AdminRestrictedZoneDetailPage zoneId="41" />);

    const help = await screen.findByRole('button', { name: 'Hướng dẫn' });
    fireEvent.click(help);
    expect(
      screen.getByRole('heading', { name: 'Hướng dẫn quản lý khu vực hạn chế' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Chỉnh sửa hình học')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đã hiểu' }));
    await waitFor(() => expect(help).toHaveFocus());
  });

  it('renders the normalized two-part MultiPolygon response for the legacy ID 5 record', async () => {
    request.mockResolvedValue({
      ...zone,
      altitudeCeilingM: null,
      geometry: {
        type: 'MultiPolygon',
        coordinates: [
          geometry.coordinates[0],
          [
            [
              [106.683, 10.768],
              [106.684, 10.768],
              [106.684, 10.769],
              [106.683, 10.768],
            ],
          ],
        ],
      },
      geometrySummary: {
        ...summary,
        bbox: [106.6, 10.7, 106.684, 10.8],
        polygonCount: 2,
        ringCount: 2,
        vertexCount: 8,
      },
      id: '5',
      name: 'SkyRoute Demo MultiPolygon Zone E',
    });

    renderPage(<AdminRestrictedZoneDetailPage zoneId="5" />);

    expect(await screen.findByText('SkyRoute Demo MultiPolygon Zone E')).toBeInTheDocument();
    expect(screen.getByText('2 / 2 / 8')).toBeInTheDocument();
    expect(screen.getByText('106.6, 10.7, 106.684, 10.8')).toBeInTheDocument();
    expect(screen.getByText('Không giới hạn đến Không giới hạn')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(/không thể hiển thị bản đồ/i);
    expect(screen.queryByRole('heading', { name: 'Đã xảy ra lỗi' })).not.toBeInTheDocument();
  });

  it('handles an invalid detail route locally without making an API request', () => {
    renderPage(<AdminRestrictedZoneDetailPage zoneId="abc" />);

    expect(screen.getByRole('heading', { name: /không tìm thấy khu vực hạn chế/i })).toBeVisible();
    expect(request).not.toHaveBeenCalled();
  });

  it('previews GeoJSON and does not import before explicit confirmation', async () => {
    let resolveCommit:
      | ((value: { createdIds: string[]; featureCount: number; previewHash: string }) => void)
      | undefined;
    const preview = {
      featureCount: 1,
      importable: true,
      previewHash: 'b'.repeat(64),
      results: [
        {
          index: 0,
          importable: true,
          proposed: { ...zone, geometry },
          validation: {
            valid: true,
            errors: [],
            warnings: [],
            normalizedGeometry: geometry,
            summary,
          },
          overlaps: null,
        },
      ],
    };
    request.mockImplementation((path?: string, init?: RequestInit) => {
      if (typeof path === 'string' && path.startsWith('/admin/restricted-zones?'))
        return Promise.resolve({ items: [], page: 1, pageSize: 25, total: 0 });
      if (path === '/admin/restricted-zones/import/preview' && init?.method === 'POST')
        return Promise.resolve(preview);
      if (path === '/admin/restricted-zones/import' && init?.method === 'POST')
        return new Promise((resolve) => {
          resolveCommit = resolve;
        });
      if (path === undefined)
        return Promise.resolve({ items: [], page: 1, pageSize: 25, total: 0 });
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<AdminRestrictedZonesPage />);
    await screen.findByText('Không có khu vực hạn chế phù hợp bộ lọc.');
    const importTrigger = screen.getByRole('button', { name: 'Nhập GeoJSON' });
    expect(importTrigger).toHaveClass('min-h-11', 'w-full', 'sm:w-auto');
    expect(importTrigger.parentElement).toHaveClass('flex-col', 'sm:flex-row');
    fireEvent.click(importTrigger);
    const file = new File(
      [JSON.stringify({ type: 'Feature', geometry, properties: { name: 'Imported' } })],
      'zone.geojson',
      { type: 'application/geo+json' },
    );
    fireEvent.change(screen.getByLabelText('Chọn tệp GeoJSON'), { target: { files: [file] } });
    expect(request.mock.calls.some(([path]) => path === '/admin/restricted-zones/import')).toBe(
      false,
    );
    expect(await screen.findByText(/sẵn sàng nhập dưới dạng bản nháp/i)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Tệp đã chọn' })).toHaveTextContent('zone.geojson');
    const invalidReplacement = new File(['not-json'], 'replacement.txt', {
      type: 'text/plain',
    });
    fireEvent.change(screen.getByLabelText('Thay tệp'), {
      target: { files: [invalidReplacement] },
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Tệp này không đúng định dạng. Hãy chọn tệp GeoJSON.',
    );
    expect(screen.getByRole('region', { name: 'Tệp đã chọn' })).toHaveTextContent('zone.geojson');

    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận nhập dưới dạng bản nháp' }));
    await waitFor(() =>
      expect(request.mock.calls.some(([path]) => path === '/admin/restricted-zones/import')).toBe(
        true,
      ),
    );
    expect(screen.getByRole('button', { name: 'Đang nhập dữ liệu...' })).toBeDisabled();
    resolveCommit?.({
      createdIds: ['42'],
      featureCount: 1,
      previewHash: preview.previewHash,
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keeps a selected GeoJSON in the dialog when preview fails safely', async () => {
    request.mockImplementation((path?: string, init?: RequestInit) => {
      if (typeof path === 'string' && path.startsWith('/admin/restricted-zones?'))
        return Promise.resolve({ items: [], page: 1, pageSize: 25, total: 0 });
      if (path === '/admin/restricted-zones/import/preview' && init?.method === 'POST')
        return Promise.reject(new Error('raw parser internals'));
      if (path === undefined)
        return Promise.resolve({ items: [], page: 1, pageSize: 25, total: 0 });
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<AdminRestrictedZonesPage />);
    await screen.findByText('Không có khu vực hạn chế phù hợp bộ lọc.');
    fireEvent.click(screen.getByRole('button', { name: 'Nhập GeoJSON' }));
    const file = new File(
      [JSON.stringify({ type: 'Feature', geometry, properties: { name: 'Imported' } })],
      'zone.geojson',
      { type: 'application/geo+json' },
    );
    fireEvent.change(screen.getByLabelText('Chọn tệp GeoJSON'), { target: { files: [file] } });

    expect(await screen.findByRole('alert')).not.toHaveTextContent('raw parser internals');
    expect(screen.getByRole('region', { name: 'Tệp đã chọn' })).toHaveTextContent('zone.geojson');
    expect(screen.getByLabelText('Thay tệp')).toBeEnabled();
  });
});
