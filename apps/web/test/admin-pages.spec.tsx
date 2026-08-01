import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminDroneModelDetailPage } from '@web/features/admin/components/admin-drone-model-detail-page';
import { AdminDroneModelsPage } from '@web/features/admin/components/admin-drone-models-page';
import { AdminUserDetailPage } from '@web/features/admin/components/admin-user-detail-page';
import { AdminUsersPage } from '@web/features/admin/components/admin-users-page';
import { ApiClientError } from '@web/features/auth/api/api-client';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: vi.fn(), replace: vi.fn() }),
}));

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

const user = {
  id: '1',
  displayName: 'Pilot One',
  email: 'pilot@example.test',
  role: 'USER' as const,
  status: 'ACTIVE' as const,
  archivedAt: null,
  createdAt: '2026-07-20T00:00:00.000Z',
  updatedAt: '2026-07-20T00:00:00.000Z',
};
const model = {
  id: '10',
  manufacturer: 'DJI',
  modelName: 'Mavic 3',
  version: 2,
  status: 'DRAFT' as const,
  weightKg: '0.895',
  cruiseSpeedMps: '12.000',
  maxSpeedMps: '19.000',
  maxWindSpeedMps: '10.000',
  nominalFlightMinutes: '46.00',
  effectiveAt: null,
  publishedAt: null,
  archivedAt: null,
  createdAt: '2026-07-20T00:00:00.000Z',
  updatedAt: '2026-07-20T00:00:00.000Z',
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

describe('Admin user management', () => {
  beforeEach(() => request.mockReset());

  it('renders list filters and performs a confirmed lock without optimistic mutation', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (typeof path === 'string' && path.startsWith('/admin/users?'))
        return Promise.resolve({ items: [user], page: 1, pageSize: 25, total: 1 });
      if (path === '/admin/users/1/actions/lock' && init?.method === 'POST')
        return Promise.resolve({ ...user, status: 'LOCKED' });
      if (path === undefined)
        return Promise.resolve({ items: [user], page: 1, pageSize: 25, total: 1 });
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<AdminUsersPage />);
    expect((await screen.findAllByText('Pilot One')).length).toBeGreaterThan(0);
    expect(screen.getByRole('columnheader', { name: 'Trạng thái' })).toBeInTheDocument();
    expect(screen.getByTestId('admin-users-mobile-list')).toHaveClass('md:hidden');
    expect(screen.getByTestId('admin-users-table')).toHaveClass('md:block');
    fireEvent.change(screen.getByLabelText('Lọc theo vai trò'), { target: { value: 'USER' } });
    await waitFor(() =>
      expect(request.mock.calls.some(([path]) => String(path).includes('role=USER'))).toBe(true),
    );
    const lockButton = within(await screen.findByTestId('admin-users-table')).getByRole('button', {
      name: 'Khóa',
    });
    expect(lockButton).toHaveTextContent('Khóa');
    expect(lockButton.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(lockButton);
    expect(request.mock.calls.some(([path]) => String(path).includes('/actions/lock'))).toBe(false);
    fireEvent.click(await screen.findByRole('button', { name: 'Khóa người dùng' }));
    await waitFor(() =>
      expect(request.mock.calls.some(([path]) => String(path).includes('/actions/lock'))).toBe(
        true,
      ),
    );
  });

  it('disables self actions and maps last-admin/conflict errors safely', async () => {
    request.mockResolvedValue({
      items: [{ ...user, id: '99', role: 'ADMIN' }],
      page: 1,
      pageSize: 25,
      total: 1,
    });
    const list = renderPage(<AdminUsersPage />);
    expect(
      (await screen.findAllByRole('button', { name: 'Khóa' })).every((item) =>
        item.hasAttribute('disabled'),
      ),
    ).toBe(true);
    expect(
      screen
        .getAllByRole('button', { name: 'Lưu trữ' })
        .every((item) => item.hasAttribute('disabled')),
    ).toBe(true);
    list.unmount();

    request.mockReset();
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (init?.method === 'POST')
        return Promise.reject(
          new ApiClientError('raw backend', {
            code: 'ADMIN_LAST_ACTIVE_ADMIN_REQUIRED',
            correlationId: 'test',
            status: 409,
          }),
        );
      return Promise.resolve(user);
    });
    renderPage(<AdminUserDetailPage userId="1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Khóa' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Khóa người dùng' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Phải duy trì ít nhất một quản trị viên đang hoạt động.',
    );
    expect(screen.queryByText('raw backend')).not.toBeInTheDocument();
  });
});

describe('Admin drone model management', () => {
  beforeEach(() => request.mockReset());

  it('renders filters and creates a validated draft', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (typeof path === 'string' && path.startsWith('/admin/drone-models?'))
        return Promise.resolve({ items: [model], page: 1, pageSize: 25, total: 1 });
      if (path === '/admin/drone-models' && init?.method === 'POST') return Promise.resolve(model);
      if (path === undefined)
        return Promise.resolve({ items: [model], page: 1, pageSize: 25, total: 1 });
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<AdminDroneModelsPage />);
    expect(await screen.findByText('Mavic 3')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Lọc theo vòng đời'), {
      target: { value: 'DRAFT' },
    });
    await waitFor(() =>
      expect(request.mock.calls.some(([path]) => String(path).includes('status=DRAFT'))).toBe(true),
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Tạo bản nháp' }).at(-1)!);
    fireEvent.change(screen.getByLabelText('Nhà sản xuất'), { target: { value: 'Autel' } });
    fireEvent.change(screen.getByLabelText('Tên mẫu'), { target: { value: 'Evo' } });
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Tạo bản nháp' }),
    );
    await waitFor(() =>
      expect(
        request.mock.calls.some(
          ([path, init]) =>
            path === '/admin/drone-models' && (init as RequestInit)?.method === 'POST',
        ),
      ).toBe(true),
    );
  });

  it('edits drafts and keeps active versions read-only while invalidating public catalog', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/admin/drone-models/10' && init?.method === undefined)
        return Promise.resolve(model);
      if (path === '/admin/drone-models/10' && init?.method === 'PATCH')
        return Promise.resolve(model);
      if (typeof path === 'string' && path.endsWith('/actions/publish'))
        return Promise.resolve({
          ...model,
          status: 'ACTIVE',
          publishedAt: '2026-07-22T00:00:00.000Z',
        });
      if (path === undefined) return Promise.resolve(model);
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    const { client } = renderPage(<AdminDroneModelDetailPage modelId="10" />);
    client.setQueryData(['drone-models'], [model]);
    expect(await screen.findByRole('button', { name: 'Lưu bản nháp' })).toBeInTheDocument();
    const publishButton = screen.getByRole('button', { name: 'Phát hành' });
    expect(publishButton.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(publishButton);
    fireEvent.click(screen.getByRole('button', { name: 'Phát hành mẫu drone' }));
    await waitFor(() =>
      expect(request.mock.calls.some(([path]) => String(path).endsWith('/actions/publish'))).toBe(
        true,
      ),
    );
    expect(client.getQueryState(['drone-models'])?.isInvalidated).toBe(true);
    expect(await screen.findByText(/chỉ có thể đọc/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lưu bản nháp' })).not.toBeInTheDocument();
  });
});
