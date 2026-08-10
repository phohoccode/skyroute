import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useSyncExternalStore } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '@web/features/auth/api/api-client';
import { CreateFlightPlanTemplateDialog } from '@web/features/flight-plan-templates/components/create-flight-plan-template-dialog';
import { FlightPlanTemplateDetailPage } from '@web/features/flight-plan-templates/components/flight-plan-template-detail-page';
import { FlightPlanTemplateListPage } from '@web/features/flight-plan-templates/components/flight-plan-template-list-page';
import type { FlightPlanTemplate } from '@web/features/flight-plan-templates/types';

const request = vi.fn();
const replace = vi.fn();
let navigationSearch = '';
const navigationListeners = new Set<() => void>();

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({
    request,
    user: { displayName: 'Người xem B', email: 'viewer-b@example.test', id: '22', role: 'USER' },
  }),
}));
vi.mock('next/navigation', () => {
  return {
    usePathname: () => '/flight-plan-templates',
    useSearchParams: () => {
      const value = useSyncExternalStore(
        (listener) => {
          navigationListeners.add(listener);
          return () => navigationListeners.delete(listener);
        },
        () => navigationSearch,
        () => navigationSearch,
      );
      return new URLSearchParams(value);
    },
    useRouter: () => ({
      replace: (href: string, options?: Readonly<{ scroll?: boolean }>) => {
        replace(href, options);
        navigationSearch = href.split('?')[1] ?? '';
        navigationListeners.forEach((listener) => listener());
      },
    }),
  };
});
vi.mock(
  '@web/features/flight-plan-templates/components/flight-plan-template-route-preview',
  () => ({ FlightPlanTemplateRoutePreview: () => <div>Bản đồ mẫu chỉ đọc</div> }),
);
vi.mock(
  '@web/features/flight-plan-templates/components/lazy-flight-plan-template-discovery-map',
  () => ({ LazyFlightPlanTemplateDiscoveryMap: () => <div>Bản đồ khám phá mẫu</div> }),
);

const template: FlightPlanTemplate = {
  author: { displayName: 'Nguyễn Quốc Việt' },
  category: 'SCENIC',
  id: '7',
  isOwner: true,
  name: 'Khảo sát tuyến A',
  description: 'Tuyến kiểm tra định kỳ',
  status: 'DRAFT',
  publishedAt: null,
  reservePercent: '25.00',
  location: { label: 'Đà Lạt, Lâm Đồng', locality: 'Đà Lạt', region: 'Lâm Đồng' },
  routeSummary: {
    bounds: { east: 106.1, north: 10.1, south: 10, west: 106 },
    centroid: { latitude: 10.05, longitude: 106.05 },
    distanceMeters: '1200.000',
    durationSeconds: '300.000',
  },
  versionId: '11',
  versionNumber: 1,
  waypointCount: 2,
  createdAt: '2026-08-01T00:00:00.000Z',
  updatedAt: '2026-08-02T00:00:00.000Z',
  usageCount: 4,
  waypoints: [
    {
      id: '1',
      order: 0,
      latitude: 10,
      longitude: 106,
      altitudeMeters: '30.000',
      speedMps: '5.000',
      hoverSeconds: '0.00',
      type: 'HOME',
    },
    {
      id: '2',
      order: 1,
      latitude: 10.1,
      longitude: 106.1,
      altitudeMeters: '40.000',
      speedMps: '6.000',
      hoverSeconds: '10.00',
      type: 'WAYPOINT',
    },
  ],
};

function renderPage(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{children}</QueryClientProvider>);
}

describe('Flight Plan Template pages', () => {
  beforeEach(() => {
    request.mockReset();
    replace.mockReset();
    navigationSearch = '';
    navigationListeners.forEach((listener) => listener());
  });

  it('separates public discovery from private templates and archives only after confirmation', async () => {
    request.mockImplementation((path: string) => {
      if (path.startsWith('/flight-plan-templates/mine?')) {
        return Promise.resolve({
          items: [template],
          page: 1,
          pageSize: 20,
          total: 1,
          totalPages: 1,
        });
      }
      if (path.startsWith('/flight-plan-templates?')) {
        return Promise.resolve({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
      }
      return Promise.resolve(undefined);
    });
    renderPage(<FlightPlanTemplateListPage />);
    expect(screen.getByRole('status', { name: 'Đang tải mẫu kế hoạch' })).toBeInTheDocument();
    expect(await screen.findByText('Chưa có mẫu được công bố')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Mẫu của tôi' }));
    expect(await screen.findByText('Khảo sát tuyến A')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ mẫu Khảo sát tuyến A' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Lưu trữ mẫu Khảo sát tuyến A?');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ mẫu' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/flight-plan-templates/7/archive', { method: 'POST' }),
    );
  });

  it('shows the real owner on public cards without leaking identity fields or duplicating mine attribution', async () => {
    request.mockImplementation((path: string) => {
      if (path.startsWith('/flight-plan-templates/mine?')) {
        return Promise.resolve({
          items: [template],
          page: 1,
          pageSize: 20,
          total: 1,
          totalPages: 1,
        });
      }
      return Promise.resolve({
        items: [
          {
            ...template,
            isOwner: false,
            status: 'PUBLISHED',
            publishedAt: '2026-08-03T00:00:00.000Z',
          },
        ],
        page: 1,
        pageSize: 20,
        total: 1,
        totalPages: 1,
      });
    });

    renderPage(<FlightPlanTemplateListPage />);

    expect(await screen.findByText('Bởi Nguyễn Quốc Việt')).toBeInTheDocument();
    expect(screen.queryByText(/viewer-b@example\.test/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Người xem B')).not.toBeInTheDocument();
    expect(screen.queryByText('owner-1')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Mẫu của tôi' }));
    expect(await screen.findByText('Khảo sát tuyến A')).toBeInTheDocument();
    expect(screen.queryByText(/^Bởi /)).not.toBeInTheDocument();
  });

  it('hydrates discovery controls from the URL and sends one canonical filtered query', async () => {
    navigationSearch =
      'q=Da+Lat&category=MOUNTAIN&minDistanceMeters=1000&maxDistanceMeters=5000&minDurationSeconds=600&maxDurationSeconds=1800&sort=MOST_USED&page=2';
    request.mockResolvedValue({
      items: [{ ...template, isOwner: false, status: 'PUBLISHED' }],
      page: 2,
      pageSize: 20,
      total: 21,
      totalPages: 2,
    });

    renderPage(<FlightPlanTemplateListPage />);

    expect(screen.getByLabelText('Danh mục')).toHaveValue('MOUNTAIN');
    expect(screen.getByLabelText('Khoảng cách')).toHaveValue('BETWEEN:1000:5000');
    expect(screen.getByLabelText('Thời lượng')).toHaveValue('BETWEEN:600:1800');
    expect(screen.getByLabelText('Sắp xếp')).toHaveValue('MOST_USED');
    expect(screen.getByLabelText('Tìm mẫu theo tên hoặc địa điểm')).toHaveValue('Da Lat');
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    const path = String(request.mock.calls[0]?.[0]);
    expect(path).toContain('/flight-plan-templates?');
    expect(path).toContain('q=Da+Lat');
    expect(path).toContain('category=MOUNTAIN');
    expect(path).toContain('sort=MOST_USED');
    expect(path).toContain('page=2');
    expect(await screen.findByText('Đà Lạt, Lâm Đồng')).toBeInTheDocument();
    expect(screen.getByText('1,2 km')).toBeInTheDocument();
    expect(screen.getByText('5 phút')).toBeInTheDocument();
    expect(screen.getByText('4 lượt dùng')).toBeInTheDocument();
    expect(screen.getByText('Bản đồ khám phá mẫu')).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /lưu nhiều/i })).not.toBeInTheDocument();
  });

  it('updates discovery URL state and resets pagination when a filter changes', async () => {
    navigationSearch = 'page=3';
    request.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
    renderPage(<FlightPlanTemplateListPage />);
    await waitFor(() => expect(request).toHaveBeenCalled());

    fireEvent.change(screen.getByLabelText('Danh mục'), { target: { value: 'COASTAL' } });

    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(expect.stringContaining('category=COASTAL'), {
        scroll: false,
      }),
    );
    expect(replace.mock.calls.at(-1)?.[0]).not.toContain('page=3');
    await waitFor(() =>
      expect(request.mock.calls.some(([path]) => String(path).includes('category=COASTAL'))).toBe(
        true,
      ),
    );
  });

  it('creates a snapshot through a validated dialog and locks server-owned fields', async () => {
    request.mockResolvedValue(template);
    renderPage(
      <CreateFlightPlanTemplateDialog
        sourceFlightPlanId="3"
        sourceFlightPlanName="Kế hoạch nguồn"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thành mẫu' }));
    fireEvent.change(screen.getByLabelText('Tên mẫu'), { target: { value: 'Mẫu mới' } });
    fireEvent.change(screen.getByLabelText('Mô tả (không bắt buộc)'), {
      target: { value: 'Mô tả' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu mẫu' }));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    const body = JSON.parse(String((request.mock.calls[0]?.[1] as RequestInit).body)) as Record<
      string,
      unknown
    >;
    expect(body).toEqual({
      category: 'OTHER',
      sourceFlightPlanId: '3',
      name: 'Mẫu mới',
      description: 'Mô tả',
    });
    expect(body).not.toHaveProperty('ownerId');
  });

  it('opens with valid prefilled metadata and no empty error alert', () => {
    renderPage(
      <CreateFlightPlanTemplateDialog
        sourceFlightPlanId="3"
        sourceFlightPlanName="Quay núi Yên Tử"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Lưu thành mẫu' }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText('Tên mẫu')).toHaveValue('Quay núi Yên Tử');
    expect(screen.getByLabelText('Mô tả (không bắt buộc)')).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows an accessible inline name error and focuses the invalid field', async () => {
    renderPage(
      <CreateFlightPlanTemplateDialog
        sourceFlightPlanId="3"
        sourceFlightPlanName="Kế hoạch nguồn"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thành mẫu' }));
    const nameInput = screen.getByLabelText('Tên mẫu');
    fireEvent.change(nameInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu mẫu' }));

    const inlineError = await screen.findByRole('alert');
    expect(inlineError).toHaveTextContent('Nhập tên mẫu kế hoạch.');
    expect(nameInput).toHaveAttribute('aria-invalid', 'true');
    expect(nameInput).toHaveAttribute('aria-describedby', inlineError.id);
    expect(nameInput).toHaveFocus();
    expect(request).not.toHaveBeenCalled();
  });

  it('keeps form data after an API error and clears the alert after a successful retry', async () => {
    request
      .mockRejectedValueOnce(
        new ApiClientError('raw backend error', {
          code: 'FLIGHT_PLAN_TEMPLATE_SOURCE_INCOMPLETE',
          correlationId: 'template-request-1',
          status: 409,
        }),
      )
      .mockResolvedValueOnce(template);
    renderPage(
      <CreateFlightPlanTemplateDialog
        sourceFlightPlanId="3"
        sourceFlightPlanName="Kế hoạch nguồn"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thành mẫu' }));
    fireEvent.change(screen.getByLabelText('Tên mẫu'), { target: { value: 'Mẫu giữ dữ liệu' } });
    fireEvent.change(screen.getByLabelText('Mô tả (không bắt buộc)'), {
      target: { value: 'Không xóa khi lỗi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu mẫu' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Kế hoạch nguồn cần có điểm xuất phát và ít nhất một điểm hành trình.',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText('Tên mẫu')).toHaveValue('Mẫu giữ dữ liệu');
    expect(screen.getByLabelText('Mô tả (không bắt buộc)')).toHaveValue('Không xóa khi lỗi');

    fireEvent.click(screen.getByRole('button', { name: 'Lưu mẫu' }));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('locks duplicate submissions while the create request is pending', async () => {
    let resolveRequest: ((value: FlightPlanTemplate) => void) | undefined;
    request.mockReturnValue(
      new Promise<FlightPlanTemplate>((resolve) => {
        resolveRequest = resolve;
      }),
    );
    renderPage(
      <CreateFlightPlanTemplateDialog
        sourceFlightPlanId="3"
        sourceFlightPlanName="Kế hoạch nguồn"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thành mẫu' }));
    const submitButton = screen.getByRole('button', { name: 'Lưu mẫu' });
    fireEvent.click(submitButton);

    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    const body = JSON.parse(String((request.mock.calls[0]?.[1] as RequestInit).body)) as Record<
      string,
      unknown
    >;
    expect(body).not.toHaveProperty('description');
    expect(screen.getByRole('button', { name: 'Đang lưu mẫu...' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Đang lưu mẫu...' }));
    expect(request).toHaveBeenCalledTimes(1);

    resolveRequest?.(template);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('loads read-only route details and updates metadata without route fields', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/flight-plan-templates/7' && init?.method === 'PATCH') {
        return Promise.resolve({ ...template, name: 'Mẫu đã đổi' });
      }
      return Promise.resolve(template);
    });
    renderPage(<FlightPlanTemplateDetailPage templateId="7" />);
    expect(await screen.findByText('Bản đồ mẫu chỉ đọc')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Tọa độ' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Tên mẫu')).toHaveValue('Khảo sát tuyến A'));
    fireEvent.change(screen.getByLabelText('Tên mẫu'), { target: { value: 'Mẫu đã đổi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thông tin' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/flight-plan-templates/7',
        expect.objectContaining({ method: 'PATCH' }),
      ),
    );
    const patchCall = request.mock.calls.find(
      ([, init]) => (init as RequestInit | undefined)?.method === 'PATCH',
    );
    const body = JSON.parse(String((patchCall?.[1] as RequestInit).body)) as Record<
      string,
      unknown
    >;
    expect(body).toEqual({
      category: 'SCENIC',
      name: 'Mẫu đã đổi',
      description: 'Tuyến kiểm tra định kỳ',
    });
    expect(body).not.toHaveProperty('waypoints');
  });

  it('renders a published template for discovery without owner mutations or private fields', async () => {
    request.mockResolvedValue({
      ...template,
      isOwner: false,
      status: 'PUBLISHED',
      publishedAt: '2026-08-03T00:00:00.000Z',
    });
    renderPage(<FlightPlanTemplateDetailPage templateId="7" />);

    expect(await screen.findByText('Mẫu công khai chỉ là điểm bắt đầu.')).toBeInTheDocument();
    expect(screen.getByText('Bởi Nguyễn Quốc Việt')).toBeInTheDocument();
    expect(screen.queryByText('Người xem B')).not.toBeInTheDocument();
    expect(screen.queryByText(/viewer-b@example\.test/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dùng mẫu' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lưu thông tin' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hủy công bố' })).not.toBeInTheDocument();
    expect(JSON.stringify(template)).not.toContain('sourceFlightPlanId');
  });

  it('renders the canonical public-safe author fallback', async () => {
    request.mockResolvedValue({
      ...template,
      author: { displayName: 'Người dùng SkyRoute' },
      isOwner: false,
      status: 'PUBLISHED',
    });

    renderPage(<FlightPlanTemplateDetailPage templateId="7" />);

    expect(await screen.findByText('Bởi Người dùng SkyRoute')).toBeInTheDocument();
  });

  it('requires explicit privacy confirmation before publishing an owner draft', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path.endsWith('/publish') && init?.method === 'POST') {
        return Promise.resolve({ ...template, status: 'PUBLISHED' });
      }
      return Promise.resolve(template);
    });
    renderPage(<FlightPlanTemplateDetailPage templateId="7" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Công bố' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      'người dùng SkyRoute khác có thể xem và dùng',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Công bố mẫu' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/flight-plan-templates/7/publish', { method: 'POST' }),
    );
  });
});
