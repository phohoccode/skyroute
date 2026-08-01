import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppShell } from '@web/components/shared/app-shell';
import { UpdateProfileForm } from '@web/features/auth/components/update-profile-form';
import { AuthProvider } from '@web/features/auth/providers/auth-provider';
import { authTokenStorage } from '@web/features/auth/storage/auth-token-storage';

vi.mock('next/navigation', () => ({
  usePathname: () => '/settings/security',
  useRouter: () => ({ replace: vi.fn() }),
}));

const user = {
  id: '1',
  email: 'pilot@example.com',
  displayName: 'SkyRoute Pilot',
  role: 'USER' as const,
  status: 'ACTIVE' as const,
  lastLoginAt: null,
  createdAt: '2026-07-19T00:00:00.000Z',
  updatedAt: '2026-07-19T00:00:00.000Z',
};

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'x-correlation-id': 'test-correlation-id' },
  });
}

function apiError(code: string, status: number): Response {
  return response(
    {
      success: false,
      error: {
        code,
        message: 'Sensitive backend detail',
        details: [],
        correlationId: 'test-correlation-id',
      },
      timestamp: '2026-07-19T00:00:00.000Z',
      path: '/auth/me',
    },
    status,
  );
}

function TestProviders({ children }: Readonly<{ children: ReactNode }>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}

function renderForm({ shell = false }: Readonly<{ shell?: boolean }> = {}) {
  authTokenStorage.write({ accessToken: 'access-token', refreshToken: 'refresh-token' });

  return render(
    <TestProviders>
      {shell ? (
        <AppShell>
          <UpdateProfileForm />
        </AppShell>
      ) : (
        <UpdateProfileForm />
      )}
    </TestProviders>,
  );
}

describe('UpdateProfileForm', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://api.test';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders safe account fields and updates the AuthProvider identity immediately', async () => {
    const updatedUser = { ...user, displayName: 'Nguyễn Minh Anh' };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(user))
      .mockResolvedValueOnce(response(updatedUser));
    vi.stubGlobal('fetch', fetcher);
    renderForm({ shell: true });

    const input = await screen.findByRole('textbox', { name: 'Tên hiển thị' });
    await waitFor(() => expect(input).toHaveValue('SkyRoute Pilot'));
    expect(screen.getAllByText('pilot@example.com').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Người dùng').length).toBeGreaterThan(0);
    expect(screen.getByText('Đang hoạt động')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /email/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /vai trò|trạng thái/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();

    fireEvent.change(input, { target: { value: '  Nguyễn Minh Anh  ' } });
    const submitButton = screen.getByRole('button', { name: 'Lưu thay đổi' });
    await waitFor(() => expect(submitButton).toBeEnabled());
    fireEvent.click(submitButton);

    expect(await screen.findByRole('status')).toHaveTextContent('Đã cập nhật hồ sơ.');
    expect(screen.getByText('Nguyễn Minh Anh')).toBeInTheDocument();
    expect(input).toHaveValue('Nguyễn Minh Anh');
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
    const updateCall = fetcher.mock.calls.find(
      ([inputValue, init]) => String(inputValue).endsWith('/auth/me') && init?.method === 'PATCH',
    );
    expect(JSON.parse(String(updateCall?.[1]?.body))).toEqual({ displayName: 'Nguyễn Minh Anh' });
    expect(new Headers(updateCall?.[1]?.headers).get('authorization')).toBe('Bearer access-token');
  });

  it.each([
    ['   ', 'Vui lòng nhập tên hiển thị.'],
    ['a'.repeat(121), 'Tên hiển thị không được dài quá 120 ký tự.'],
  ])('blocks an invalid display name', async (displayName, message) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response(user));
    vi.stubGlobal('fetch', fetcher);
    renderForm();

    const input = await screen.findByRole('textbox', { name: 'Tên hiển thị' });
    await waitFor(() => expect(input).toHaveValue('SkyRoute Pilot'));
    fireEvent.change(input, { target: { value: displayName } });

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('prevents duplicate profile submissions while a request is pending', async () => {
    let resolveUpdate: ((value: Response) => void) | undefined;
    const pendingUpdate = new Promise<Response>((resolve) => {
      resolveUpdate = resolve;
    });
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(user))
      .mockImplementationOnce(() => pendingUpdate);
    vi.stubGlobal('fetch', fetcher);
    renderForm();

    const input = await screen.findByRole('textbox', { name: 'Tên hiển thị' });
    await waitFor(() => expect(input).toHaveValue('SkyRoute Pilot'));
    fireEvent.change(input, { target: { value: 'Tên mới' } });
    const submitButton = screen.getByRole('button', { name: 'Lưu thay đổi' });
    await waitFor(() => expect(submitButton).toBeEnabled());
    const form = submitButton.closest('form');
    expect(form).not.toBeNull();
    fireEvent.submit(form!);
    fireEvent.submit(form!);

    await waitFor(() =>
      expect(
        fetcher.mock.calls.filter(
          ([inputValue, init]) =>
            String(inputValue).endsWith('/auth/me') && init?.method === 'PATCH',
        ),
      ).toHaveLength(1),
    );
    resolveUpdate?.(response({ ...user, displayName: 'Tên mới' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Đã cập nhật hồ sơ.');
  });

  it('shows a safe retry message without exposing backend details', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(user))
      .mockResolvedValueOnce(apiError('INTERNAL_FAILURE', 500));
    vi.stubGlobal('fetch', fetcher);
    renderForm();

    const input = await screen.findByRole('textbox', { name: 'Tên hiển thị' });
    await waitFor(() => expect(input).toHaveValue('SkyRoute Pilot'));
    fireEvent.change(input, { target: { value: 'Tên mới' } });
    const submitButton = screen.getByRole('button', { name: 'Lưu thay đổi' });
    await waitFor(() => expect(submitButton).toBeEnabled());
    fireEvent.click(submitButton);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'SkyRoute tạm thời không khả dụng. Vui lòng thử lại sau ít phút.',
    );
    expect(screen.queryByText('Sensitive backend detail')).not.toBeInTheDocument();
    expect(authTokenStorage.read()).not.toBeNull();
  });
});
