import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChangePasswordForm } from '@web/features/auth/components/change-password-form';
import { AuthProvider } from '@web/features/auth/providers/auth-provider';
import { authTokenStorage } from '@web/features/auth/storage/auth-token-storage';

const replace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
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

function apiError(code: string): Response {
  return response(
    {
      success: false,
      error: {
        code,
        message: 'Request rejected',
        details: [],
        correlationId: 'test-correlation-id',
      },
      timestamp: '2026-07-19T00:00:00.000Z',
      path: '/auth/change-password',
    },
    400,
  );
}

function renderForm() {
  authTokenStorage.write({ accessToken: 'access-token', refreshToken: 'refresh-token' });

  return render(
    <AuthProvider>
      <ChangePasswordForm />
    </AuthProvider>,
  );
}

function fillValidForm() {
  fireEvent.change(screen.getByLabelText('Mật khẩu hiện tại'), {
    target: { value: 'current-password' },
  });
  fireEvent.change(screen.getByLabelText('Mật khẩu mới'), {
    target: { value: 'a-new-safe-password' },
  });
  fireEvent.change(screen.getByLabelText('Xác nhận mật khẩu mới'), {
    target: { value: 'a-new-safe-password' },
  });
}

describe('ChangePasswordForm', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://api.test';
    replace.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('validates confirmation and refuses to submit the confirmation field', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(response(user)));
    renderForm();

    await waitFor(() => expect(screen.getByLabelText('Mật khẩu hiện tại')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Mật khẩu hiện tại'), {
      target: { value: 'current-password' },
    });
    fireEvent.change(screen.getByLabelText('Mật khẩu mới'), {
      target: { value: 'a-new-safe-password' },
    });
    fireEvent.change(screen.getByLabelText('Xác nhận mật khẩu mới'), {
      target: { value: 'different-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));

    expect(await screen.findByText('Mật khẩu mới xác nhận không khớp.')).toBeInTheDocument();
  });

  it('toggles password visibility without submitting the form', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response(user));
    vi.stubGlobal('fetch', fetcher);
    renderForm();

    const currentPassword = await screen.findByLabelText('Mật khẩu hiện tại');
    expect(currentPassword).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getAllByRole('button', { name: 'Hiện mật khẩu' })[0]!);
    expect(currentPassword).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getAllByRole('button', { name: 'Ẩn mật khẩu' })[0]!);
    expect(currentPassword).toHaveAttribute('type', 'password');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('clears tokens and redirects to login after a successful password change', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(user))
      .mockResolvedValueOnce(response({ success: true }));
    vi.stubGlobal('fetch', fetcher);
    renderForm();

    await waitFor(() => expect(screen.getByLabelText('Mật khẩu hiện tại')).toBeInTheDocument());
    fillValidForm();
    fireEvent.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login?passwordChanged=1'));
    expect(authTokenStorage.read()).toBeNull();
    const changeCall = fetcher.mock.calls.find(([input]) =>
      String(input).endsWith('/auth/change-password'),
    );
    expect(JSON.parse(String(changeCall?.[1]?.body))).toEqual({
      currentPassword: 'current-password',
      newPassword: 'a-new-safe-password',
    });
    expect(new Headers(changeCall?.[1]?.headers).get('authorization')).toBe('Bearer access-token');
  });

  it('prevents duplicate password-change submissions while the request is pending', async () => {
    let resolveChange: ((value: Response) => void) | undefined;
    const pendingChange = new Promise<Response>((resolve) => {
      resolveChange = resolve;
    });
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(user))
      .mockImplementationOnce(() => pendingChange);
    vi.stubGlobal('fetch', fetcher);
    renderForm();

    await waitFor(() => expect(screen.getByLabelText('Mật khẩu hiện tại')).toBeInTheDocument());
    fillValidForm();
    const form = screen.getByRole('button', { name: 'Đổi mật khẩu' }).closest('form');
    expect(form).not.toBeNull();
    fireEvent.submit(form!);
    fireEvent.submit(form!);

    await waitFor(() =>
      expect(
        fetcher.mock.calls.filter(([input]) => String(input).endsWith('/auth/change-password')),
      ).toHaveLength(1),
    );
    resolveChange?.(response({ success: true }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login?passwordChanged=1'));
  });

  it.each([
    ['INVALID_CURRENT_PASSWORD', 'Mật khẩu hiện tại không đúng.'],
    ['PASSWORD_REUSE_NOT_ALLOWED', 'Mật khẩu mới phải khác mật khẩu hiện tại.'],
    ['ACCOUNT_LOCKED', 'Tài khoản này đã bị khóa.'],
    ['ACCOUNT_ARCHIVED', 'Tài khoản này đã được lưu trữ.'],
    ['INVALID_ACCESS_TOKEN', 'Phiên đã hết hạn. Vui lòng đăng nhập lại.'],
  ])('maps %s to a safe message', async (code, message) => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(user))
      .mockResolvedValueOnce(apiError(code));
    vi.stubGlobal('fetch', fetcher);
    renderForm();

    await waitFor(() => expect(screen.getByLabelText('Mật khẩu hiện tại')).toBeInTheDocument());
    fillValidForm();
    fireEvent.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(authTokenStorage.read()).toEqual({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
    });
  });
});
