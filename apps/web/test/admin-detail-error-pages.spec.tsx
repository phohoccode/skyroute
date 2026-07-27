import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminAuditDetailPage } from '@web/features/admin/components/admin-audit-detail-page';
import { AdminUserDetailPage } from '@web/features/admin/components/admin-user-detail-page';
import { ApiClientError } from '@web/features/auth/api/api-client';

const useQuery = vi.fn();

vi.mock('@tanstack/react-query', () => ({
  useMutation: () => ({ isPending: false }),
  useQuery: (...arguments_: unknown[]) => useQuery(...arguments_),
  useQueryClient: () => ({ invalidateQueries: vi.fn(), setQueryData: vi.fn() }),
}));

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({
    request: vi.fn(),
    state: {
      status: 'authenticated',
      user: { id: '1', role: 'ADMIN' },
    },
  }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: vi.fn(), replace: vi.fn() }),
}));

describe('Admin detail error mapping', () => {
  beforeEach(() => useQuery.mockReset());

  it.each([
    ['người dùng', <AdminUserDetailPage key="user" userId="404" />],
    ['sự kiện kiểm toán', <AdminAuditDetailPage auditId="404" key="audit" />],
  ])('maps a missing %s to contextual 404 without retry', (resourceName, component) => {
    useQuery.mockReturnValue({
      error: new ApiClientError('raw backend resource detail', {
        code: 'RESOURCE_NOT_FOUND',
        correlationId: 'admin-detail-404',
        status: 404,
      }),
      isError: true,
      isLoading: false,
      isPending: false,
      refetch: vi.fn(),
    });

    render(component);
    expect(
      screen.getByRole('heading', { name: `Không tìm thấy ${resourceName}` }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /thử lại/i })).not.toBeInTheDocument();
    expect(screen.queryByText('raw backend resource detail')).not.toBeInTheDocument();
  });
});
