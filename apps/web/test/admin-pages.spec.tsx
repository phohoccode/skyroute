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
    fireEvent.change(screen.getByLabelText('Hãng sản xuất'), { target: { value: 'Autel' } });
    fireEvent.change(screen.getByLabelText('Tên mẫu drone'), { target: { value: 'Evo' } });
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
    const createCall = request.mock.calls.find(
      ([path, init]) =>
        path === '/admin/drone-models' && (init as RequestInit | undefined)?.method === 'POST',
    );
    expect(JSON.parse(String((createCall?.[1] as RequestInit | undefined)?.body))).toEqual({
      cruiseSpeedMps: 1,
      manufacturer: 'Autel',
      maxSpeedMps: 1,
      maxWindSpeedMps: 0,
      modelName: 'Evo',
      nominalFlightMinutes: 1,
      version: 1,
      weightKg: 1,
    });
  });

  it('previews JSON arrays and sends exactly one atomic bulk request after confirmation', async () => {
    let resolveCreate:
      | ((value: Readonly<{ createdCount: number; items: readonly (typeof model)[] }>) => void)
      | undefined;
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (typeof path === 'string' && path.startsWith('/admin/drone-models?'))
        return Promise.resolve({ items: [model], page: 1, pageSize: 25, total: 1 });
      if (path === '/admin/drone-models/bulk-drafts' && init?.method === 'POST')
        return new Promise<Readonly<{ createdCount: number; items: readonly (typeof model)[] }>>(
          (resolve) => {
            resolveCreate = resolve;
          },
        );
      if (path === undefined)
        return Promise.resolve({ items: [model], page: 1, pageSize: 25, total: 1 });
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<AdminDroneModelsPage />);
    await screen.findByText('Mavic 3');
    const trigger = screen.getAllByRole('button', { name: 'Tạo bản nháp' }).at(-1)!;
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Tạo bản nháp mẫu drone' });
    expect(dialog).toHaveAccessibleDescription(/dán danh sách JSON để tạo nhiều mẫu/);
    expect(
      within(dialog).getByRole('button', { name: 'Đóng cửa sổ tạo mẫu drone' }),
    ).toBeInTheDocument();
    const manualTab = within(dialog).getByRole('tab', { name: 'Nhập thủ công' });
    manualTab.focus();
    fireEvent.keyDown(manualTab, { key: 'ArrowRight' });
    expect(within(dialog).getByRole('tab', { name: 'Nhập hàng loạt bằng JSON' })).toHaveFocus();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dùng JSON mẫu' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kiểm tra dữ liệu' }));

    expect(
      request.mock.calls.filter(
        ([path, init]) =>
          path === '/admin/drone-models/bulk-drafts' &&
          (init as RequestInit | undefined)?.method === 'POST',
      ),
    ).toHaveLength(0);
    expect(
      within(dialog).getByRole('heading', { name: 'Đã kiểm tra 2 mẫu drone' }),
    ).toBeInTheDocument();
    const submitButton = within(dialog).getByRole('button', { name: 'Tạo 2 bản nháp' });
    fireEvent.click(submitButton);
    fireEvent.click(submitButton);

    await waitFor(() =>
      expect(
        request.mock.calls.filter(
          ([path, init]) =>
            path === '/admin/drone-models/bulk-drafts' &&
            (init as RequestInit | undefined)?.method === 'POST',
        ),
      ).toHaveLength(1),
    );
    expect(within(dialog).getByRole('button', { name: 'Đang tạo 2 bản nháp...' })).toBeDisabled();
    const createCall = request.mock.calls.find(
      ([path, init]) =>
        path === '/admin/drone-models/bulk-drafts' &&
        (init as RequestInit | undefined)?.method === 'POST',
    );
    const payload = JSON.parse(String((createCall?.[1] as RequestInit | undefined)?.body)) as {
      items: readonly unknown[];
    };
    expect(payload.items).toHaveLength(2);
    expect(payload.items[0]).toMatchObject({
      manufacturer: 'SkyRoute Demo',
      modelName: 'Survey One',
      version: 1,
    });

    resolveCreate?.({ createdCount: 2, items: [model, { ...model, id: '11' }] });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveTextContent('Đã tạo 2 bản nháp mẫu drone.');

    fireEvent.click(screen.getAllByRole('button', { name: 'Tạo bản nháp' }).at(-1)!);
    const reopened = screen.getByRole('dialog');
    fireEvent.click(within(reopened).getByRole('tab', { name: 'Nhập hàng loạt bằng JSON' }));
    expect(within(reopened).getByLabelText('Danh sách mẫu drone dạng JSON')).toHaveValue('');
    expect(within(reopened).getByRole('button', { name: 'Kiểm tra dữ liệu trước' })).toBeDisabled();
  });

  it('keeps JSON preview open and maps atomic database conflicts by item', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (typeof path === 'string' && path.startsWith('/admin/drone-models?'))
        return Promise.resolve({ items: [model], page: 1, pageSize: 25, total: 1 });
      if (path === '/admin/drone-models/bulk-drafts' && init?.method === 'POST')
        return Promise.reject(
          new ApiClientError('raw SQL duplicate constraint', {
            code: 'DRONE_MODEL_BULK_CONFLICT',
            correlationId: 'bulk-conflict',
            details: ['Mẫu số 2: Phiên bản 1 của DJI Neo đã tồn tại.'],
            status: 409,
          }),
        );
      if (path === undefined)
        return Promise.resolve({ items: [model], page: 1, pageSize: 25, total: 1 });
      return Promise.reject(new Error(`Unexpected ${path}`));
    });
    renderPage(<AdminDroneModelsPage />);
    await screen.findByText('Mavic 3');
    fireEvent.click(screen.getAllByRole('button', { name: 'Tạo bản nháp' }).at(-1)!);
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Nhập hàng loạt bằng JSON' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dùng JSON mẫu' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kiểm tra dữ liệu' }));
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Tạo 2 bản nháp' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Mẫu số 2: Phiên bản 1 của DJI Neo đã tồn tại.');
    expect(alert).toHaveTextContent('Không có bản nháp nào được tạo.');
    expect(alert).not.toHaveTextContent('raw SQL duplicate constraint');
    expect(
      within(dialog).getByRole('heading', { name: 'Đã kiểm tra 2 mẫu drone' }),
    ).toBeInTheDocument();
  });

  it('edits drafts and keeps active versions read-only while invalidating public catalog', async () => {
    request.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/admin/drone-models/10' && init?.method === undefined)
        return Promise.resolve(model);
      if (path === '/admin/drone-models/10' && init?.method === 'PATCH') {
        const payload = JSON.parse(String(init.body)) as { weightKg: number };
        return Promise.resolve({ ...model, weightKg: payload.weightKg.toFixed(3) });
      }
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
    fireEvent.change(document.querySelector<HTMLInputElement>('#drone-model-weightKg')!, {
      target: { value: '1.6' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu bản nháp' }));
    await waitFor(() =>
      expect(
        request.mock.calls.some(
          ([path, init]) => path === '/admin/drone-models/10' && init?.method === 'PATCH',
        ),
      ).toBe(true),
    );
    const updateCall = request.mock.calls.find(
      ([path, init]) => path === '/admin/drone-models/10' && init?.method === 'PATCH',
    );
    expect(JSON.parse(String((updateCall?.[1] as RequestInit).body))).toEqual({
      cruiseSpeedMps: 12,
      expectedUpdatedAt: model.updatedAt,
      maxSpeedMps: 19,
      maxWindSpeedMps: 10,
      nominalFlightMinutes: 46,
      weightKg: 1.6,
    });
    expect(await screen.findByDisplayValue('1.6')).toBeInTheDocument();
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
