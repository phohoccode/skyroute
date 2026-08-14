import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminAuditDetailPage } from '@web/features/admin/components/admin-audit-detail-page';
import { AdminAuditPage } from '@web/features/admin/components/admin-audit-page';
import { AdminProviderStatusPage } from '@web/features/admin/components/admin-provider-status-page';

const request = vi.fn();
const replace = vi.fn();
let currentSearchParams = new URLSearchParams();
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/audit',
  useRouter: () => ({ replace }),
  useSearchParams: () => currentSearchParams,
}));
vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({
    request,
    state: {
      status: 'authenticated',
      user: { displayName: 'Admin', email: 'admin@example.test', id: '1', role: 'ADMIN' },
    },
  }),
}));

const item = {
  action: 'USER_LOCKED',
  actor: { id: '1', identifier: 'admin@example.test', role: 'ADMIN', status: 'ACTIVE' },
  changedFields: ['status'],
  entityId: '2',
  entityType: 'USER',
  id: '10',
  method: 'POST',
  occurredAt: '2026-07-22T00:00:00.000Z',
  path: '/admin/users/2/actions/lock',
  requestId: 'request-1',
  result: 'SUCCEEDED',
  snapshots: {
    after: { isPresent: true, isTruncated: false, originalSize: 20, storedSize: 20 },
    before: { isPresent: true, isTruncated: false, originalSize: 20, storedSize: 20 },
  },
} as const;

function renderPage(children: ReactNode) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      {children}
    </QueryClientProvider>,
  );
}

describe('Admin audit and provider status', () => {
  beforeEach(() => {
    currentSearchParams = new URLSearchParams();
    request.mockReset();
    replace.mockReset();
  });

  afterEach(() => vi.useRealTimers());

  it('debounces audit text search and updates the URL once with the final value', async () => {
    vi.useFakeTimers();
    request.mockImplementation((path: string) => {
      if (path === '/admin/audit/options')
        return Promise.resolve({ actions: [], entityTypes: [], modules: [], results: [] });
      if (path.startsWith('/admin/audit?'))
        return Promise.resolve({ items: [], page: 1, pageSize: 25, total: 0 });
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<AdminAuditPage />);
    await act(async () => Promise.resolve());
    request.mockClear();
    replace.mockClear();

    const searchInput = screen.getByLabelText('Tìm sự kiện kiểm toán');
    fireEvent.change(searchInput, { target: { value: 'a' } });
    fireEvent.change(searchInput, { target: { value: 'actor' } });
    fireEvent.change(searchInput, { target: { value: 'actor@example.test' } });

    expect(searchInput).toHaveValue('actor@example.test');
    expect(request).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(299));
    expect(request).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1);
      await Promise.resolve();
    });
    const auditRequests = request.mock.calls.filter(([path]) =>
      String(path).startsWith('/admin/audit?'),
    );
    expect(auditRequests).toHaveLength(1);
    expect(auditRequests[0]?.[0]).toContain('search=actor%40example.test');
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(expect.stringContaining('search=actor%40example.test'), {
      scroll: false,
    });
  });

  it('restores raw search and pagination from browser navigation without rewriting it', async () => {
    currentSearchParams = new URLSearchParams('page=1&pageSize=25&search=initial');
    request.mockImplementation((path: string) => {
      if (path === '/admin/audit/options')
        return Promise.resolve({ actions: [], entityTypes: [], modules: [], results: [] });
      if (path.startsWith('/admin/audit?'))
        return Promise.resolve({ items: [], page: 1, pageSize: 25, total: 0 });
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(
      <QueryClientProvider client={client}>
        <AdminAuditPage />
      </QueryClientProvider>,
    );
    expect(screen.getByLabelText('Tìm sự kiện kiểm toán')).toHaveValue('initial');
    await act(async () => Promise.resolve());
    request.mockClear();
    replace.mockClear();

    currentSearchParams = new URLSearchParams('page=2&pageSize=25&search=restored');
    view.rerender(
      <QueryClientProvider client={client}>
        <AdminAuditPage />
      </QueryClientProvider>,
    );
    await act(async () => Promise.resolve());

    expect(screen.getByLabelText('Tìm sự kiện kiểm toán')).toHaveValue('restored');
    expect(
      request.mock.calls.some(([path]) =>
        String(path).includes('page=2&pageSize=25&search=restored'),
      ),
    ).toBe(true);
    expect(replace).not.toHaveBeenCalled();
  });

  it('renders server-side audit filters, rows, URL state and pagination', async () => {
    request.mockImplementation((path: string) => {
      if (path === '/admin/audit/options')
        return Promise.resolve({
          actions: ['USER_LOCKED'],
          entityTypes: ['USER'],
          modules: ['USERS'],
          results: ['SUCCEEDED'],
        });
      if (path.startsWith('/admin/audit?'))
        return Promise.resolve({ items: [item], page: 1, pageSize: 25, total: 26 });
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<AdminAuditPage />);

    expect((await screen.findAllByText('admin@example.test')).length).toBe(2);
    expect(screen.getByRole('columnheader', { name: 'Trường đã thay đổi' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Lọc theo kết quả'), { target: { value: 'SUCCEEDED' } });
    await waitFor(() =>
      expect(request.mock.calls.some(([path]) => String(path).includes('result=SUCCEEDED'))).toBe(
        true,
      ),
    );
    expect(replace).toHaveBeenCalledWith(expect.stringContaining('result=SUCCEEDED'), {
      scroll: false,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp theo' }));
    await waitFor(() =>
      expect(request.mock.calls.some(([path]) => String(path).includes('page=2'))).toBe(true),
    );
  });

  it('renders structured diff, redaction notice, entity and related-request links', async () => {
    request.mockResolvedValue({
      ...item,
      after: { fields: { refreshToken: '[REDACTED]', status: 'LOCKED' } },
      before: { fields: { status: 'ACTIVE' } },
      createdAt: item.occurredAt,
      diff: [
        {
          after: 'LOCKED',
          before: 'ACTIVE',
          changeType: 'CHANGED',
          displayLabel: 'status',
          path: 'fields.status',
          redacted: false,
        },
      ],
      metadata: null,
      metadataVersion: 'v1',
      parentEntityId: null,
      parentEntityType: null,
      redaction: { applied: true, paths: ['fields.refreshToken'] },
    });
    renderPage(<AdminAuditDetailPage auditId="10" />);

    expect(await screen.findByRole('heading', { name: 'Trước và sau' })).toBeInTheDocument();
    expect(
      screen.getByText('Các giá trị cũ nhạy cảm đã được che khi đọc sự kiện này.'),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Đang hoạt động').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Người dùng #2' })).toHaveAttribute(
      'href',
      '/admin/users/2',
    );
    expect(screen.getByRole('link', { name: 'request-1' })).toHaveAttribute(
      'href',
      '/admin/audit?requestId=request-1',
    );
  });

  it('presents template moderation audit codes as Vietnamese business labels', async () => {
    request.mockResolvedValue({
      ...item,
      action: 'FLIGHT_PLAN_TEMPLATE_HIDDEN',
      after: { moderationRevision: 2, status: 'HIDDEN' },
      before: { moderationRevision: 1, status: 'PUBLISHED' },
      changedFields: ['status', 'moderationRevision'],
      diff: [
        {
          after: 'HIDDEN',
          before: 'PUBLISHED',
          changeType: 'CHANGED',
          displayLabel: 'moderation Revision',
          path: 'moderationRevision',
          redacted: false,
        },
      ],
      entityId: '9',
      entityType: 'FLIGHT_PLAN_TEMPLATE',
      redaction: { applied: false, paths: [] },
    });
    renderPage(<AdminAuditDetailPage auditId="10" />);

    expect(
      await screen.findByRole('heading', { name: 'Đã ẩn mẫu kế hoạch bay' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Mẫu kế hoạch bay #9')).toBeInTheDocument();
    expect(screen.getAllByText('Lần kiểm duyệt').length).toBeGreaterThan(0);
    expect(screen.getByText('Đã ẩn')).toBeInTheDocument();
    expect(screen.queryByText('FLIGHT_PLAN_TEMPLATE')).not.toBeInTheDocument();
    expect(screen.queryByText('moderation Revision')).not.toBeInTheDocument();
  });

  it('renders textual provider states and performs a forced manual refresh', async () => {
    const provider = {
      key: 'MYSQL',
      label: 'MySQL',
      latencyMs: 3,
      lastSuccessfulCheck: item.occurredAt,
      message: 'Có thể kết nối MySQL.',
      status: 'UP',
    };
    const response = {
      alerts: [],
      deadLetters: { count: 14, items: [] },
      errors: [],
      generatedAt: item.occurredAt,
      metrics: [{ count: 1, labels: {}, maximum: 1, name: 'readiness_status', total: 1 }],
      providers: {
        components: [provider],
        generatedAt: item.occurredAt,
        overallStatus: 'UP',
        policyVersion: 'admin-provider-status-v1',
      },
      queues: [
        {
          counts: { active: 0, completed: 3, delayed: 0, failed: 0, waiting: 0 },
          jobName: 'execute-foundation-v1',
          name: 'flight-analysis',
          status: 'UP',
        },
      ],
      readiness: {
        components: [
          {
            code: 'MYSQL_READY',
            key: 'MYSQL',
            lastFailureAt: null,
            lastSuccessAt: item.occurredAt,
            latencyMs: 3,
            message: 'MYSQL đã sẵn sàng.',
            required: true,
            status: 'UP',
          },
        ],
        status: 'READY',
        timestamp: item.occurredAt,
      },
    };
    request.mockResolvedValue(response);
    renderPage(<AdminProviderStatusPage />);

    expect(await screen.findByText('MySQL đang hoạt động bình thường.')).toBeInTheDocument();
    expect(screen.queryByText('MYSQL_READY')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Hoạt động hàng đợi' })).toBeInTheDocument();
    expect(screen.getByText('14 bản ghi dead-letter của ứng dụng')).toBeInTheDocument();
    expect(
      screen.getByText(/số này không phải tổng job thất bại BullMQ còn được lưu/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Đang chờ' })).toBeInTheDocument();
    expect(screen.getByText('Chưa ghi nhận cảnh báo.')).toBeInTheDocument();
    expect(screen.getAllByText('Hoạt động').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Hoạt động')[0]?.closest('[data-variant]')).toHaveAttribute(
      'data-variant',
      'success',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Làm mới trạng thái' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('/admin/operations?refresh=true'));
  });

  it('distinguishes a deterministic scanner from live ClamAV without raw provider codes', async () => {
    request.mockResolvedValue({
      alerts: [],
      deadLetters: { count: 0, items: [] },
      errors: [],
      generatedAt: item.occurredAt,
      metrics: [],
      providers: {
        components: [
          {
            key: 'MALWARE_SCANNER',
            label: 'Bộ quét kiểm thử',
            latencyMs: 1,
            lastSuccessfulCheck: item.occurredAt,
            message: 'Test scanner active.',
            scannerAssurance: 'TEST_SCANNER',
            status: 'DEGRADED',
          },
        ],
        generatedAt: item.occurredAt,
        overallStatus: 'DEGRADED',
        policyVersion: 'admin-provider-status-v1',
      },
      queues: [],
      readiness: {
        components: [
          {
            code: 'DETERMINISTIC_TEST_ACTIVE',
            key: 'MALWARE_SCANNER',
            lastFailureAt: item.occurredAt,
            lastSuccessAt: null,
            latencyMs: 1,
            message: 'Test scanner active.',
            required: true,
            status: 'DOWN',
          },
        ],
        status: 'NOT_READY',
        timestamp: item.occurredAt,
      },
    });
    renderPage(<AdminProviderStatusPage />);

    expect(await screen.findByRole('heading', { name: 'Bộ quét kiểm thử' })).toBeInTheDocument();
    expect(screen.getByText('Chế độ thử nghiệm')).toBeInTheDocument();
    expect(screen.getAllByText(/không phải phần mềm chống mã độc thực tế/i)).not.toHaveLength(0);
    expect(screen.queryByText(/DETERMINISTIC_TEST/)).not.toBeInTheDocument();
  });
});
