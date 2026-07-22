import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminAuditDetailPage } from '@web/features/admin/components/admin-audit-detail-page';
import { AdminAuditPage } from '@web/features/admin/components/admin-audit-page';
import { AdminProviderStatusPage } from '@web/features/admin/components/admin-provider-status-page';

const request = vi.fn();
const replace = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/audit',
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(),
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
    request.mockReset();
    replace.mockReset();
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

    expect(await screen.findByText('admin@example.test')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Changed fields' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Filter by result'), { target: { value: 'SUCCEEDED' } });
    await waitFor(() =>
      expect(request.mock.calls.some(([path]) => String(path).includes('result=SUCCEEDED'))).toBe(
        true,
      ),
    );
    expect(replace).toHaveBeenCalledWith(expect.stringContaining('result=SUCCEEDED'), {
      scroll: false,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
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

    expect(await screen.findByRole('heading', { name: 'Before and after' })).toBeInTheDocument();
    expect(
      screen.getByText('Sensitive legacy values were redacted while reading this event.'),
    ).toBeInTheDocument();
    expect(screen.getByText('ACTIVE')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'USER #2' })).toHaveAttribute('href', '/admin/users/2');
    expect(screen.getByRole('link', { name: 'request-1' })).toHaveAttribute(
      'href',
      '/admin/audit?requestId=request-1',
    );
  });

  it('renders textual provider states and performs a forced manual refresh', async () => {
    const response = {
      components: [
        {
          key: 'MYSQL',
          label: 'MySQL',
          latencyMs: 3,
          lastSuccessfulCheck: item.occurredAt,
          message: 'MySQL is reachable.',
          status: 'UP',
        },
      ],
      generatedAt: item.occurredAt,
      overallStatus: 'UP',
      policyVersion: 'admin-provider-status-v1',
    };
    request.mockResolvedValue(response);
    renderPage(<AdminProviderStatusPage />);

    expect(await screen.findByText('MySQL is reachable.')).toBeInTheDocument();
    expect(screen.getAllByText('UP').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh status' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/admin/provider-status?refresh=true'),
    );
  });
});
