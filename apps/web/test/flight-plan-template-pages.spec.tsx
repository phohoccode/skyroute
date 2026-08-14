import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useSyncExternalStore } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '@web/features/auth/api/api-client';
import { flightPlanTemplateQueryKeys } from '@web/features/flight-plan-templates/api/flight-plan-template-api';
import { CreateFlightPlanTemplateDialog } from '@web/features/flight-plan-templates/components/create-flight-plan-template-dialog';
import { FlightPlanTemplateDetailPage } from '@web/features/flight-plan-templates/components/flight-plan-template-detail-page';
import { FlightPlanTemplateListPage } from '@web/features/flight-plan-templates/components/flight-plan-template-list-page';
import { FlightPlanTemplateSaveButton } from '@web/features/flight-plan-templates/components/flight-plan-template-save-button';
import { FlightPlanTemplateVersionPanel } from '@web/features/flight-plan-templates/components/flight-plan-template-version-panel';
import { FlightPlanTemplateMediaGallery } from '@web/features/flight-plan-templates/components/flight-plan-template-media-gallery';
import { FlightPlanTemplateMediaManager } from '@web/features/flight-plan-templates/components/flight-plan-template-media-manager';
import { FlightPlanTemplateRatingPanel } from '@web/features/flight-plan-templates/components/flight-plan-template-rating-panel';
import { FlightPlanTemplateReviewList } from '@web/features/flight-plan-templates/components/flight-plan-template-review-list';
import type {
  FlightPlanTemplate,
  FlightPlanTemplateResponse,
} from '@web/features/flight-plan-templates/types';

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
  averageRating: null,
  author: { displayName: 'Nguyễn Quốc Việt' },
  category: 'SCENIC',
  confirmedFlightCount: 2,
  cover: null,
  id: '7',
  isOwner: true,
  moderation: null,
  name: 'Khảo sát tuyến A',
  description: 'Tuyến kiểm tra định kỳ',
  status: 'DRAFT',
  publishedAt: null,
  ratingCount: 0,
  reviewCount: 0,
  ratingEligibility: {
    canRate: false,
    eligibleVersions: [],
    hasConfirmedFlight: false,
    hasUsedTemplate: false,
    reason: 'OWN_TEMPLATE',
  },
  reservePercent: '25.00',
  poiCount: 0,
  saveCount: 0,
  savedByCurrentUser: false,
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
  useCount: 4,
  usedByCurrentUser: false,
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
      poi: null,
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
      poi: null,
    },
  ],
  gallery: [],
  myRating: null,
  myReview: null,
};

const templateVersions = [
  {
    createdAt: '2026-08-01T00:00:00.000Z',
    id: '11',
    isCurrent: true,
    isPending: false,
    confirmedFlightCount: 2,
    poiCount: 0,
    reservePercent: '25.00',
    routeSummary: template.routeSummary,
    versionNumber: 1,
    waypointCount: 2,
  },
] as const;

function renderPage(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    ...render(<QueryClientProvider client={client}>{children}</QueryClientProvider>),
    client,
  };
}

describe('Flight Plan Template pages', () => {
  beforeEach(() => {
    request.mockReset();
    replace.mockReset();
    navigationSearch = '';
    navigationListeners.forEach((listener) => listener());
  });

  it('opens the public gallery preview with accessible image text and caption', async () => {
    const media = {
      altText: 'Drone bay phía trên bờ biển',
      caption: 'Bình minh nhìn về hướng đông.',
      fullUrl: 'https://storage.example/full.webp',
      height: 900,
      id: '31',
      sortOrder: 0,
      url: 'https://storage.example/card.webp',
      width: 1600,
    } as const;
    render(<FlightPlanTemplateMediaGallery gallery={[media]} />);

    expect(screen.getByRole('img', { name: media.altText })).toHaveAttribute('loading', 'lazy');
    fireEvent.click(screen.getByRole('button', { name: `Mở ảnh: ${media.altText}` }));
    expect(screen.getByRole('dialog')).toHaveTextContent(media.caption);
    expect(screen.getByRole('img', { name: media.altText })).toHaveAttribute('src', media.fullUrl);
  });

  it('uploads selected template images with per-file alt text and no JSON content header', async () => {
    request.mockResolvedValue({});
    renderPage(<FlightPlanTemplateMediaManager template={template} />);
    const file = new File(['valid-image'], 'cover.jpg', { type: 'image/jpeg' });

    fireEvent.change(screen.getByLabelText(/Chọn tệp ảnh JPEG, PNG hoặc WebP/), {
      target: { files: [file] },
    });
    fireEvent.change(screen.getByLabelText('Mô tả thay thế cho cover.jpg'), {
      target: { value: 'Lộ trình ven biển nhìn từ trên cao' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tải 1 ảnh' }));

    await waitFor(() => expect(request).toHaveBeenCalled());
    const [path, init] = request.mock.calls[0] as [string, RequestInit];
    expect(path).toBe('/flight-plan-templates/7/media');
    expect(init.body).toBeInstanceOf(FormData);
    expect(init.headers).toBeUndefined();
    const body = init.body as FormData;
    expect(body.get('altText')).toBe('Lộ trình ven biển nhìn từ trên cao');
    expect(body.get('file')).toBe(file);
  });

  it('sets cover, reorders and confirms removal through scoped media commands', async () => {
    const gallery = [
      {
        altText: 'Ảnh A',
        caption: null,
        fullUrl: 'https://storage.example/a-full.webp',
        height: 600,
        id: '31',
        sortOrder: 0,
        url: 'https://storage.example/a-card.webp',
        width: 800,
      },
      {
        altText: 'Ảnh B',
        caption: null,
        fullUrl: 'https://storage.example/b-full.webp',
        height: 600,
        id: '32',
        sortOrder: 1,
        url: 'https://storage.example/b-card.webp',
        width: 800,
      },
    ] as const;
    request.mockResolvedValue({});
    renderPage(<FlightPlanTemplateMediaManager template={{ ...template, gallery }} />);

    const coverButtons = screen.getAllByRole('button', { name: 'Đặt làm ảnh bìa' });
    fireEvent.click(coverButtons[1]!);
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/flight-plan-templates/7/cover',
        expect.objectContaining({ method: 'PUT' }),
      ),
    );

    fireEvent.click(screen.getAllByRole('button', { name: 'Di chuyển ảnh sang phải' })[0]!);
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/flight-plan-templates/7/media/order',
        expect.objectContaining({ body: JSON.stringify({ mediaIds: ['32', '31'] }) }),
      ),
    );

    fireEvent.click(screen.getAllByRole('button', { name: 'Xóa ảnh' })[0]!);
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Xóa ảnh khỏi mẫu?');
    fireEvent.click(screen.getByRole('button', { name: 'Xóa ảnh' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/flight-plan-templates/7/media/31', {
        method: 'DELETE',
      }),
    );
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
      if (path === '/flight-plan-templates/7/archive') return Promise.resolve(template);
      return Promise.resolve(undefined);
    });
    renderPage(<FlightPlanTemplateListPage />);
    expect(screen.getByRole('status', { name: 'Đang tải mẫu kế hoạch' })).toBeInTheDocument();
    expect(await screen.findByText('Chưa có mẫu được công bố')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mở mẫu của tôi' })).toHaveAttribute(
      'href',
      '/flight-plan-templates?tab=mine',
    );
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
    expect(screen.getByText('2 chuyến bay đã xác nhận')).toBeInTheDocument();
    expect(screen.getByText('Bản đồ khám phá mẫu')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /lưu nhiều/i })).toBeInTheDocument();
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

  it('distinguishes filtered-empty from load errors and offers the correct next action', async () => {
    navigationSearch = 'q=khong-co';
    request.mockResolvedValueOnce({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
    renderPage(<FlightPlanTemplateListPage />);

    expect(await screen.findByText('Không có mẫu phù hợp')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
    expect(replace).toHaveBeenLastCalledWith('/flight-plan-templates', { scroll: false });

    request.mockRejectedValue(
      new ApiClientError('raw server failure', {
        code: 'UNEXPECTED_ERROR',
        correlationId: 'template-list-1',
        status: 503,
      }),
    );
    navigationSearch = 'tab=saved';
    navigationListeners.forEach((listener) => listener());

    expect(await screen.findByRole('alert')).toHaveTextContent('Dịch vụ tạm thời không khả dụng');
    expect(screen.queryByText('Bạn chưa lưu mẫu kế hoạch nào')).not.toBeInTheDocument();
  });

  it('recovers a stale URL page to the last available page', async () => {
    navigationSearch = 'page=4';
    request.mockResolvedValue({
      items: [template],
      page: 4,
      pageSize: 20,
      total: 40,
      totalPages: 2,
    });
    renderPage(<FlightPlanTemplateListPage />);

    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith('/flight-plan-templates?page=2', { scroll: false }),
    );
  });

  it('loads saved and used libraries from distinct URL-backed tabs without exposing unavailable templates', async () => {
    navigationSearch = 'tab=saved';
    request.mockImplementation((path: string) => {
      if (path.startsWith('/flight-plan-templates/saved?')) {
        return Promise.resolve({
          items: [
            {
              ...template,
              isOwner: false,
              savedAt: '2026-08-09T00:00:00.000Z',
              savedByCurrentUser: true,
              status: 'PUBLISHED',
            },
          ],
          page: 1,
          pageSize: 20,
          total: 1,
          totalPages: 1,
        });
      }
      if (path.startsWith('/flight-plan-templates/used?')) {
        return Promise.resolve({
          items: [
            {
              currentAvailability: 'UNAVAILABLE',
              lastUsedAt: '2026-08-09T00:00:00.000Z',
              lastUsedVersionNumber: 1,
              relatedFlightPlan: { archived: false, id: 'plan-9', name: 'Kế hoạch của tôi' },
              template: null,
              templateId: 'private-template',
              timesUsedByCurrentUser: 2,
            },
          ],
          page: 1,
          pageSize: 20,
          total: 1,
          totalPages: 1,
        });
      }
      return Promise.resolve(undefined);
    });

    renderPage(<FlightPlanTemplateListPage />);

    expect(await screen.findByText('Khảo sát tuyến A')).toBeInTheDocument();
    expect(request.mock.calls.filter(([path]) => String(path).includes('/saved?'))).toHaveLength(1);
    fireEvent.click(screen.getByRole('tab', { name: 'Đã sử dụng' }));
    expect(await screen.findByText('Mẫu không còn được chia sẻ')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem kế hoạch đã tạo' })).toHaveAttribute(
      'href',
      '/flight-plans/plan-9',
    );
    expect(screen.queryByRole('link', { name: 'Dùng lại' })).not.toBeInTheDocument();
    expect(screen.queryByText('owner-1')).not.toBeInTheDocument();
    expect(replace).toHaveBeenLastCalledWith('/flight-plan-templates?tab=used', { scroll: false });
  });

  it('saves a public template with an explicit pressed state and the idempotent endpoint', async () => {
    request.mockResolvedValue({ saved: true });
    renderPage(
      <FlightPlanTemplateSaveButton
        template={{ ...template, isOwner: false, status: 'PUBLISHED' }}
      />,
    );

    const saveButton = screen.getByRole('button', { name: 'Lưu mẫu Khảo sát tuyến A' });
    expect(saveButton).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(saveButton);

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/flight-plan-templates/7/save', { method: 'PUT' }),
    );
    expect(await screen.findByText('Đã lưu mẫu.')).toBeInTheDocument();
  });

  it('creates a pending route snapshot and promotes it only after owner confirmation', async () => {
    let versions: readonly Record<string, unknown>[] = templateVersions;
    const pendingVersion = {
      ...templateVersions[0],
      createdAt: '2026-08-10T00:00:00.000Z',
      id: '12',
      isCurrent: false,
      isPending: true,
      versionNumber: 2,
    };
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/flight-plan-templates/7/versions' && init?.method === 'POST') {
        versions = [pendingVersion, templateVersions[0]];
        return Promise.resolve({ ...pendingVersion, waypoints: template.waypoints });
      }
      if (path === '/flight-plan-templates/7/versions') return Promise.resolve(versions);
      if (path === '/flight-plan-templates/7/versions/12/publish') {
        versions = [
          { ...pendingVersion, isCurrent: true, isPending: false },
          { ...templateVersions[0], isCurrent: false },
        ];
        return Promise.resolve({
          ...pendingVersion,
          isCurrent: true,
          isPending: false,
          waypoints: template.waypoints,
        });
      }
      if (path === '/flight-plan-templates/7/versions/11') {
        return Promise.resolve({ ...templateVersions[0], waypoints: template.waypoints });
      }
      if (path === '/flight-plan-templates/7/versions/12') {
        return Promise.resolve({ ...pendingVersion, waypoints: template.waypoints });
      }
      if (path.startsWith('/flight-plans?')) {
        return Promise.resolve({
          items: [
            {
              archived: false,
              batteryId: 'battery-1',
              batteryName: 'Pin 1',
              createdAt: '2026-08-10T00:00:00.000Z',
              id: 'plan-2',
              name: 'Kế hoạch nguồn V2',
              reservePercent: '20.00',
              routeComplete: true,
              routeVersion: 1,
              scheduledAt: '2026-08-11T00:00:00.000Z',
              status: 'DRAFT',
              updatedAt: '2026-08-10T00:00:00.000Z',
              userDroneId: 'drone-1',
              userDroneName: 'Drone 1',
            },
          ],
          page: 1,
          pageSize: 100,
          total: 1,
          totalPages: 1,
        });
      }
      return Promise.resolve(undefined);
    });

    renderPage(<FlightPlanTemplateVersionPanel template={{ ...template, status: 'PUBLISHED' }} />);
    expect(await screen.findByText('Phiên bản 1 - hiện tại')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tạo phiên bản' }));
    const sourceSelect = await screen.findByLabelText('Kế hoạch nguồn');
    await waitFor(() => expect(sourceSelect).toBeEnabled());
    fireEvent.change(sourceSelect, { target: { value: 'plan-2' } });
    const createButton = screen.getByRole('button', { name: 'Tạo bản chờ' });
    await waitFor(() => expect(createButton).toBeEnabled());
    fireEvent.click(createButton);

    expect(await screen.findByText('Phiên bản 2 - đang chờ')).toBeInTheDocument();
    expect(screen.getByText('Phiên bản 1 - hiện tại')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Phát hành' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      'Các kế hoạch đã tạo vẫn giữ phiên bản cũ',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Phát hành phiên bản' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/flight-plan-templates/7/versions/12/publish', {
        method: 'POST',
      }),
    );
    expect(await screen.findByText('Phiên bản 2 hiện là phiên bản đang dùng.')).toBeInTheDocument();
  });

  it('edits and clears POI only on a pending version with a strict nested payload', async () => {
    const pendingSummary = {
      ...templateVersions[0],
      id: '12',
      isCurrent: false,
      isPending: true,
      poiCount: 1,
      versionNumber: 2,
    };
    let pendingDetail = {
      ...pendingSummary,
      waypoints: [
        template.waypoints[0],
        {
          ...template.waypoints[1],
          poi: {
            description: 'Góc nhìn dọc bờ biển.',
            title: 'Bãi Sau',
            type: 'PHOTO' as const,
          },
        },
      ],
    };
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/flight-plan-templates/7/versions') {
        return Promise.resolve([{ ...pendingSummary, poiCount: pendingDetail.poiCount }]);
      }
      if (path === '/flight-plan-templates/7/versions/12' && init?.method !== 'PATCH') {
        return Promise.resolve(pendingDetail);
      }
      if (
        path === '/flight-plan-templates/7/versions/12/waypoints/2/poi' &&
        init?.method === 'PATCH'
      ) {
        const body = JSON.parse(String(init.body)) as {
          poi: FlightPlanTemplate['waypoints'][number]['poi'];
        };
        pendingDetail = {
          ...pendingDetail,
          poiCount: body.poi === null ? 0 : 1,
          waypoints: pendingDetail.waypoints.map((waypoint) =>
            waypoint.id === '2' ? { ...waypoint, poi: body.poi } : waypoint,
          ),
        };
        return Promise.resolve(pendingDetail);
      }
      return Promise.resolve(undefined);
    });

    renderPage(<FlightPlanTemplateVersionPanel template={template} />);
    expect(await screen.findByText('Bãi Sau')).toBeInTheDocument();
    expect(screen.getByText('Điểm chụp ảnh')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Chỉnh sửa' })[1] as HTMLElement);
    fireEvent.change(screen.getByLabelText('Loại điểm'), { target: { value: 'VIDEO' } });
    fireEvent.change(screen.getByLabelText('Tên điểm'), {
      target: { value: 'Hải đăng Vũng Tàu' },
    });
    fireEvent.change(screen.getByLabelText('Gợi ý'), {
      target: { value: 'Quay panorama hướng biển.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu điểm nổi bật' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/flight-plan-templates/7/versions/12/waypoints/2/poi',
        expect.objectContaining({ method: 'PATCH' }),
      ),
    );
    const firstPatch = request.mock.calls.find(
      ([path, init]) =>
        String(path).endsWith('/waypoints/2/poi') &&
        (init as RequestInit | undefined)?.method === 'PATCH',
    );
    expect(JSON.parse(String((firstPatch?.[1] as RequestInit).body))).toEqual({
      poi: {
        description: 'Quay panorama hướng biển.',
        title: 'Hải đăng Vũng Tàu',
        type: 'VIDEO',
      },
    });
    expect(await screen.findByText('Đã cập nhật điểm nổi bật.')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Chỉnh sửa' })[1] as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ đánh dấu' }));
    await waitFor(() =>
      expect(
        request.mock.calls.filter(([path]) => String(path).endsWith('/waypoints/2/poi')),
      ).toHaveLength(2),
    );
    const secondPatch = request.mock.calls.filter(([path]) =>
      String(path).endsWith('/waypoints/2/poi'),
    )[1];
    expect(secondPatch).toEqual([
      '/flight-plan-templates/7/versions/12/waypoints/2/poi',
      expect.objectContaining({ body: JSON.stringify({ poi: null }), method: 'PATCH' }),
    ]);
    expect(await screen.findByText('Đã xóa thông tin điểm nổi bật.')).toBeInTheDocument();
    expect(screen.getAllByText('Không đánh dấu là điểm nổi bật')).toHaveLength(2);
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
      if (path === '/flight-plan-templates/7/versions') return Promise.resolve(templateVersions);
      if (path === '/flight-plan-templates/7/versions/11') {
        return Promise.resolve({ ...templateVersions[0], waypoints: template.waypoints });
      }
      return Promise.resolve(template);
    });
    renderPage(<FlightPlanTemplateDetailPage templateId="7" />);
    expect(await screen.findByText('Bản đồ mẫu chỉ đọc')).toBeInTheDocument();
    expect(screen.getByText('4 lượt dùng')).toBeInTheDocument();
    expect(screen.getByText('0 lượt lưu')).toBeInTheDocument();
    expect(screen.getAllByText('2 chuyến bay đã xác nhận')).not.toHaveLength(0);
    expect(
      screen.getByText(/đây không phải chứng nhận an toàn hoặc phê duyệt bay/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/verified safe|được phép bay/i)).not.toBeInTheDocument();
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

  it('renders public POI content in route order with translated types and React escaping', async () => {
    request.mockResolvedValue({
      ...template,
      isOwner: false,
      poiCount: 1,
      publishedAt: '2026-08-03T00:00:00.000Z',
      status: 'PUBLISHED',
      waypoints: [
        template.waypoints[0],
        {
          ...template.waypoints[1],
          poi: {
            description: '<script>alert(1)</script>',
            title: 'Hải đăng Vũng Tàu',
            type: 'VIDEO' as const,
          },
        },
      ],
    });

    renderPage(<FlightPlanTemplateDetailPage templateId="7" />);

    expect(await screen.findByText('Hải đăng Vũng Tàu')).toBeInTheDocument();
    expect(screen.getByText('Điểm quay')).toBeInTheDocument();
    expect(screen.getByText('<script>alert(1)</script>')).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
    expect(screen.queryByText('VIDEO')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chỉnh sửa' })).not.toBeInTheDocument();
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
      if (path === '/flight-plan-templates/7/versions') return Promise.resolve(templateVersions);
      if (path === '/flight-plan-templates/7/versions/11') {
        return Promise.resolve({ ...templateVersions[0], waypoints: template.waypoints });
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

  it('keeps authenticated detail context while an owner archive response is refetched', async () => {
    const { myRating, myReview, ratingEligibility, ...baseResponse } = template;
    const archivedResponse: FlightPlanTemplateResponse = {
      ...baseResponse,
      publishedAt: null,
      status: 'ARCHIVED',
    };
    const archivedDetail: FlightPlanTemplate = {
      ...archivedResponse,
      myRating,
      myReview,
      ratingEligibility: { ...ratingEligibility, reason: 'OWN_TEMPLATE' },
    };
    let detailRequests = 0;
    let resolveArchive!: (value: FlightPlanTemplateResponse) => void;
    let resolveRefetch!: (value: FlightPlanTemplate) => void;
    const archiveResponse = new Promise<FlightPlanTemplateResponse>((resolve) => {
      resolveArchive = resolve;
    });
    const refetchResponse = new Promise<FlightPlanTemplate>((resolve) => {
      resolveRefetch = resolve;
    });
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/flight-plan-templates/7/archive' && init?.method === 'POST') {
        return archiveResponse;
      }
      if (path === '/flight-plan-templates/7') {
        detailRequests += 1;
        return detailRequests === 1 ? Promise.resolve(template) : refetchResponse;
      }
      if (path === '/flight-plan-templates/7/versions') return Promise.resolve(templateVersions);
      if (path === '/flight-plan-templates/7/versions/11') {
        return Promise.resolve({ ...templateVersions[0], waypoints: template.waypoints });
      }
      return Promise.resolve(undefined);
    });

    renderPage(<FlightPlanTemplateDetailPage templateId="7" />);

    expect(
      await screen.findByText('Chủ sở hữu không thể đánh giá mẫu của chính mình.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ' }));
    const confirmButton = screen.getByRole('button', { name: 'Lưu trữ mẫu' });
    fireEvent.click(confirmButton);
    await waitFor(() =>
      expect(
        request.mock.calls.filter(
          ([path, init]) =>
            path === '/flight-plan-templates/7/archive' && (init as RequestInit).method === 'POST',
        ),
      ).toHaveLength(1),
    );
    fireEvent.click(confirmButton);
    expect(
      request.mock.calls.filter(
        ([path, init]) =>
          path === '/flight-plan-templates/7/archive' && (init as RequestInit).method === 'POST',
      ),
    ).toHaveLength(1);

    resolveArchive(archivedResponse);

    expect(await screen.findByText('Đã lưu trữ')).toBeInTheDocument();
    expect(
      screen.getByText('Chủ sở hữu không thể đánh giá mẫu của chính mình.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Chưa thể tải trạng thái đánh giá. Hãy tải lại trang.'),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lưu trữ' })).not.toBeInTheDocument();

    resolveRefetch(archivedDetail);
    await waitFor(() => expect(detailRequests).toBe(2));
    expect(screen.getByText('Đã lưu trữ')).toBeInTheDocument();
  });

  it('cancels a stale detail refetch before applying an archive response', async () => {
    const { myRating, myReview, ratingEligibility, ...baseResponse } = template;
    const archivedResponse: FlightPlanTemplateResponse = {
      ...baseResponse,
      publishedAt: null,
      status: 'ARCHIVED',
    };
    const archivedDetail: FlightPlanTemplate = {
      ...archivedResponse,
      myRating,
      myReview,
      ratingEligibility,
    };
    let detailRequests = 0;
    let staleSignal: AbortSignal | undefined;
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/flight-plan-templates/7/archive' && init?.method === 'POST') {
        return Promise.resolve(archivedResponse);
      }
      if (path === '/flight-plan-templates/7') {
        detailRequests += 1;
        if (detailRequests === 1) return Promise.resolve(template);
        if (detailRequests === 2) {
          staleSignal = init?.signal ?? undefined;
          return new Promise((_resolve, reject) => {
            staleSignal?.addEventListener(
              'abort',
              () => reject(new DOMException('Request aborted', 'AbortError')),
              { once: true },
            );
          });
        }
        return Promise.resolve(archivedDetail);
      }
      if (path === '/flight-plan-templates/7/versions') return Promise.resolve(templateVersions);
      if (path === '/flight-plan-templates/7/versions/11') {
        return Promise.resolve({ ...templateVersions[0], waypoints: template.waypoints });
      }
      return Promise.resolve(undefined);
    });

    const { client } = renderPage(<FlightPlanTemplateDetailPage templateId="7" />);
    await screen.findByText('Chủ sở hữu không thể đánh giá mẫu của chính mình.');

    void client.invalidateQueries({ queryKey: flightPlanTemplateQueryKeys.detail('7') });
    await waitFor(() => expect(detailRequests).toBe(2));
    expect(staleSignal).toBeInstanceOf(AbortSignal);

    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ mẫu' }));

    expect(await screen.findByText('Đã lưu trữ')).toBeInTheDocument();
    expect(staleSignal?.aborted).toBe(true);
    await waitFor(() => expect(detailRequests).toBe(3));
    expect(
      screen.getByText('Chủ sở hữu không thể đánh giá mẫu của chính mình.'),
    ).toBeInTheDocument();
  });

  it('keeps the owner detail intact when archive fails', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/flight-plan-templates/7/archive' && init?.method === 'POST') {
        return Promise.reject(
          new ApiClientError('raw archive failure', {
            code: 'FLIGHT_PLAN_TEMPLATE_STATE_CONFLICT',
            correlationId: null,
            status: 409,
          }),
        );
      }
      if (path === '/flight-plan-templates/7/versions') return Promise.resolve(templateVersions);
      if (path === '/flight-plan-templates/7/versions/11') {
        return Promise.resolve({ ...templateVersions[0], waypoints: template.waypoints });
      }
      return Promise.resolve(template);
    });

    renderPage(<FlightPlanTemplateDetailPage templateId="7" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Lưu trữ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ mẫu' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Bản nháp')).toBeInTheDocument();
    expect(
      screen.getByText('Chủ sở hữu không thể đánh giá mẫu của chính mình.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('raw archive failure')).not.toBeInTheDocument();
  });

  it('renders a safe non-editable state when rating eligibility is missing', () => {
    renderPage(
      <FlightPlanTemplateRatingPanel
        template={{
          ...template,
          myRating: {
            createdAt: '2026-08-10T00:00:00.000Z',
            score: 4,
            templateVersionId: '11',
            updatedAt: '2026-08-10T00:00:00.000Z',
            versionNumber: 1,
          },
          ratingEligibility: undefined,
        }}
      />,
    );

    expect(
      screen.getByText('Chưa thể tải trạng thái đánh giá. Hãy tải lại trang.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Số sao' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gửi đánh giá' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cập nhật đánh giá' })).not.toBeInTheDocument();
  });

  it('renders aggregate rating without exposing individual raters', async () => {
    request.mockResolvedValue({
      ...template,
      averageRating: 4.25,
      isOwner: false,
      ratingCount: 4,
      ratingEligibility: {
        canRate: false,
        eligibleVersions: [],
        hasConfirmedFlight: false,
        hasUsedTemplate: false,
        reason: 'NOT_USED',
      },
      status: 'PUBLISHED',
    });

    renderPage(<FlightPlanTemplateDetailPage templateId="7" />);

    expect(await screen.findByText('4,3 (4)')).toBeInTheDocument();
    expect(screen.getByText('4,3/5 từ 4 lượt · 0 nhận xét')).toBeInTheDocument();
    expect(
      screen.getByText('Tạo và lưu một kế hoạch từ mẫu này để có thể đánh giá.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/viewer-b@example\.test/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/user-2|flight-plan-/i)).not.toBeInTheDocument();
  });

  it('submits an accessible integer rating for an explicitly eligible used version', async () => {
    const eligibleTemplate: FlightPlanTemplate = {
      ...template,
      isOwner: false,
      status: 'PUBLISHED',
      ratingEligibility: {
        canRate: true,
        eligibleVersions: [
          {
            hasConfirmedFlight: true,
            lastUsedAt: '2026-08-12T00:00:00.000Z',
            versionId: '12',
            versionNumber: 2,
          },
          {
            hasConfirmedFlight: false,
            lastUsedAt: '2026-08-10T00:00:00.000Z',
            versionId: '11',
            versionNumber: 1,
          },
        ],
        hasConfirmedFlight: true,
        hasUsedTemplate: true,
        reason: null,
      },
    };
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path.includes('/reviews?')) {
        return Promise.resolve({ items: [], page: 1, pageSize: 10, total: 0, totalPages: 0 });
      }
      if (path.endsWith('/rating') && init?.method === 'PUT') {
        return Promise.resolve({
          averageRating: 4,
          myRating: {
            createdAt: '2026-08-12T00:00:00.000Z',
            score: 4,
            templateVersionId: '11',
            updatedAt: '2026-08-12T00:00:00.000Z',
            versionNumber: 1,
          },
          ratingCount: 1,
          ratingEligibility: eligibleTemplate.ratingEligibility,
        });
      }
      return Promise.resolve(eligibleTemplate);
    });

    renderPage(<FlightPlanTemplateDetailPage templateId="7" />);

    expect(await screen.findByRole('group', { name: 'Số sao' })).toBeInTheDocument();
    const fourStars = screen.getByLabelText('4 sao');
    fireEvent.click(fourStars);
    expect(fourStars).toBeChecked();
    const versionSelect = screen.getByLabelText('Phiên bản đã sử dụng');
    fireEvent.change(versionSelect, { target: { value: '11' } });
    expect(versionSelect).toHaveValue('11');
    fireEvent.change(document.querySelector('#template-rating-review')!, {
      target: { value: '  Lộ trình rõ ràng và dễ tái sử dụng.  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi đánh giá' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/flight-plan-templates/7/rating',
        expect.objectContaining({ method: 'PUT' }),
      ),
    );
    const call = request.mock.calls.find(
      ([path, init]) => String(path).endsWith('/rating') && (init as RequestInit).method === 'PUT',
    );
    expect(JSON.parse(String((call?.[1] as RequestInit).body))).toEqual({
      reviewBody: 'Lộ trình rõ ràng và dễ tái sử dụng.',
      score: 4,
      templateVersionId: '11',
    });
    expect(
      screen.getAllByText(/không phải chứng nhận an toàn hoặc phê duyệt bay/i).length,
    ).toBeGreaterThan(0);
  });

  it('renders public-safe reviews, confirmed usage and escaped plain text', async () => {
    request.mockResolvedValue({
      items: [
        {
          body: '<script>alert(1)</script>\nNội dung dòng hai',
          createdAt: '2026-08-12T00:00:00.000Z',
          hasConfirmedUsage: true,
          id: '51',
          reviewer: { displayName: 'Reviewer Alpha' },
          score: 5,
          updatedAt: '2026-08-13T00:00:00.000Z',
          version: { versionNumber: 2 },
        },
      ],
      page: 1,
      pageSize: 10,
      total: 1,
      totalPages: 1,
    });

    renderPage(<FlightPlanTemplateReviewList reviewCount={1} templateId="7" />);

    expect(await screen.findByText('Reviewer Alpha')).toBeInTheDocument();
    expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
    expect(screen.getByLabelText('5 trên 5 sao')).toBeInTheDocument();
    expect(document.body.textContent).toContain('Phiên bản 2');
    expect(document.body.textContent).toContain('Đã thực hiện chuyến bay');
    expect(document.body.textContent).not.toContain('viewer@example.test');
    expect(JSON.stringify(request.mock.calls)).not.toContain('flightPlanId');
    expect(request).toHaveBeenCalledWith(
      '/flight-plan-templates/7/reviews?page=1&pageSize=10&sort=NEWEST',
      expect.anything(),
    );
  });

  it('sorts and paginates reviews without mixing authenticated review state into the key', async () => {
    request.mockImplementation((path: string) => {
      const page = path.includes('page=2') ? 2 : 1;
      return Promise.resolve({
        items: [
          {
            body: `Review page ${page}`,
            createdAt: '2026-08-12T00:00:00.000Z',
            hasConfirmedUsage: false,
            id: String(50 + page),
            reviewer: { displayName: 'Reviewer Beta' },
            score: 4,
            updatedAt: '2026-08-12T00:00:00.000Z',
            version: { versionNumber: 1 },
          },
        ],
        page,
        pageSize: 10,
        total: 11,
        totalPages: 2,
      });
    });

    renderPage(<FlightPlanTemplateReviewList reviewCount={11} templateId="7" />);
    expect(await screen.findByText('Review page 1')).toBeInTheDocument();

    fireEvent.change(document.querySelector('#template-review-sort')!, {
      target: { value: 'OLDEST' },
    });
    await waitFor(() =>
      expect(request.mock.calls.some(([path]) => String(path).includes('sort=OLDEST'))).toBe(true),
    );

    const nextButton = screen.getByRole('button', { name: /Trang sau/ });
    await waitFor(() => expect(nextButton).not.toBeDisabled());
    fireEvent.click(nextButton);
    expect(await screen.findByText('Review page 2')).toBeInTheDocument();
    expect(
      request.mock.calls.some(([path]) =>
        String(path).includes('/reviews?page=2&pageSize=10&sort=OLDEST'),
      ),
    ).toBe(true);
  });

  it('shows review loading, safe error retry and the empty state', async () => {
    request
      .mockRejectedValueOnce(
        new ApiClientError('raw review backend failure', {
          code: 'UNEXPECTED_ERROR',
          correlationId: 'review-list-1',
          status: 503,
        }),
      )
      .mockResolvedValueOnce({
        items: [],
        page: 1,
        pageSize: 10,
        total: 0,
        totalPages: 0,
      });

    renderPage(<FlightPlanTemplateReviewList reviewCount={0} templateId="7" />);

    expect(document.querySelector('[role="status"]')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).not.toHaveTextContent('raw review backend failure');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Chưa có nhận xét nào.')).toBeInTheDocument();
  });

  it('confirms deletion of only the current user rating', async () => {
    const ratedTemplate: FlightPlanTemplate = {
      ...template,
      isOwner: false,
      myRating: {
        createdAt: '2026-08-10T00:00:00.000Z',
        score: 3,
        templateVersionId: '11',
        updatedAt: '2026-08-10T00:00:00.000Z',
        versionNumber: 1,
      },
      ratingEligibility: {
        canRate: true,
        eligibleVersions: [
          {
            hasConfirmedFlight: false,
            lastUsedAt: '2026-08-10T00:00:00.000Z',
            versionId: '11',
            versionNumber: 1,
          },
        ],
        hasConfirmedFlight: false,
        hasUsedTemplate: true,
        reason: null,
      },
      status: 'PUBLISHED',
    };
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path.includes('/reviews?')) {
        return Promise.resolve({ items: [], page: 1, pageSize: 10, total: 0, totalPages: 0 });
      }
      if (path.endsWith('/rating') && init?.method === 'DELETE') return Promise.resolve();
      return Promise.resolve(ratedTemplate);
    });
    renderPage(<FlightPlanTemplateDetailPage templateId="7" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Xóa đánh giá' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Điểm đánh giá của bạn sẽ bị xóa');
    fireEvent.click(screen.getAllByRole('button', { name: 'Xóa đánh giá' }).at(-1)!);
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/flight-plan-templates/7/rating', {
        method: 'DELETE',
      }),
    );
  });

  it('deletes only the review and explicitly preserves the current star rating', async () => {
    const reviewedTemplate: FlightPlanTemplate = {
      ...template,
      isOwner: false,
      myRating: {
        createdAt: '2026-08-10T00:00:00.000Z',
        score: 4,
        templateVersionId: '11',
        updatedAt: '2026-08-10T00:00:00.000Z',
        versionNumber: 1,
      },
      myReview: {
        body: 'Nhận xét hiện có',
        createdAt: '2026-08-10T00:00:00.000Z',
        id: '51',
        moderationReason: null,
        moderationStatus: 'VISIBLE',
        updatedAt: '2026-08-10T00:00:00.000Z',
      },
      ratingEligibility: {
        canRate: true,
        eligibleVersions: [
          {
            hasConfirmedFlight: false,
            lastUsedAt: '2026-08-10T00:00:00.000Z',
            versionId: '11',
            versionNumber: 1,
          },
        ],
        hasConfirmedFlight: false,
        hasUsedTemplate: true,
        reason: null,
      },
      reviewCount: 1,
      status: 'PUBLISHED',
    };
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path.includes('/reviews?')) {
        return Promise.resolve({ items: [], page: 1, pageSize: 10, total: 0, totalPages: 0 });
      }
      if (path.endsWith('/review') && init?.method === 'DELETE') return Promise.resolve();
      return Promise.resolve(reviewedTemplate);
    });

    renderPage(<FlightPlanTemplateDetailPage templateId="7" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Xóa nhận xét' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('điểm sao vẫn được giữ lại');
    fireEvent.click(screen.getAllByRole('button', { name: 'Xóa nhận xét' }).at(-1)!);
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/flight-plan-templates/7/review', {
        method: 'DELETE',
      }),
    );
    expect(
      request.mock.calls.some(
        ([path, init]) =>
          String(path).endsWith('/rating') &&
          (init as RequestInit | undefined)?.method === 'DELETE',
      ),
    ).toBe(false);
  });

  it('locks duplicate rating submissions and maps an ineligible-version API error safely', async () => {
    const eligibleTemplate: FlightPlanTemplate = {
      ...template,
      isOwner: false,
      ratingEligibility: {
        canRate: true,
        eligibleVersions: [
          {
            hasConfirmedFlight: false,
            lastUsedAt: '2026-08-10T00:00:00.000Z',
            versionId: '11',
            versionNumber: 1,
          },
        ],
        hasConfirmedFlight: false,
        hasUsedTemplate: true,
        reason: null,
      },
      status: 'PUBLISHED',
    };
    let rejectRating: ((reason: unknown) => void) | undefined;
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path.includes('/reviews?')) {
        return Promise.resolve({ items: [], page: 1, pageSize: 10, total: 0, totalPages: 0 });
      }
      if (path.endsWith('/rating') && init?.method === 'PUT') {
        return new Promise((_, reject) => {
          rejectRating = reject;
        });
      }
      return Promise.resolve(eligibleTemplate);
    });
    renderPage(<FlightPlanTemplateDetailPage templateId="7" />);

    fireEvent.click(await screen.findByLabelText('5 sao'));
    fireEvent.click(screen.getByRole('button', { name: 'Gửi đánh giá' }));
    const pendingButton = await screen.findByRole('button', { name: 'Đang lưu...' });
    expect(pendingButton).toBeDisabled();
    fireEvent.click(pendingButton);
    expect(
      request.mock.calls.filter(
        ([path, init]) =>
          String(path).endsWith('/rating') && (init as RequestInit | undefined)?.method === 'PUT',
      ),
    ).toHaveLength(1);

    rejectRating?.(
      new ApiClientError('raw backend text', {
        code: 'FLIGHT_PLAN_TEMPLATE_RATING_VERSION_NOT_ELIGIBLE',
        correlationId: null,
        status: 409,
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Phiên bản đã chọn không còn thuộc các phiên bản bạn đã sử dụng.',
    );
    expect(screen.queryByText('raw backend text')).not.toBeInTheDocument();
  });
});
