import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LoginForm, getSafeReturnTo } from '@web/features/auth/components/login-form';
import { AuthProvider } from '@web/features/auth/providers/auth-provider';
import { authTokenStorage } from '@web/features/auth/storage/auth-token-storage';

const { replace, searchParams } = vi.hoisted(() => ({
  replace: vi.fn(),
  searchParams: { value: '' },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(searchParams.value),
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

function apiError(code: string, status = 401): Response {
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
      path: '/auth/login',
    },
    status,
  );
}

function renderForm() {
  return render(
    <AuthProvider>
      <LoginForm />
    </AuthProvider>,
  );
}

describe('LoginForm', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://api.test';
    replace.mockReset();
    searchParams.value = '';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('accepts internal return paths and rejects external or protocol-relative values', () => {
    expect(getSafeReturnTo('/dashboard')).toBe('/dashboard');
    expect(getSafeReturnTo('//outside.example')).toBe('/dashboard');
    expect(getSafeReturnTo('https://outside.example')).toBe('/dashboard');
    expect(getSafeReturnTo('/admin/audit', 'USER')).toBe('/dashboard');
    expect(getSafeReturnTo('/admin/audit', 'ADMIN')).toBe('/admin/audit');
    expect(getSafeReturnTo('/dashboard?access_token=secret')).toBe('/dashboard');
    expect(getSafeReturnTo('/dashboard#token')).toBe('/dashboard');
    expect(getSafeReturnTo(null)).toBe('/dashboard');
  });

  it('validates input and keeps the password hidden until the accessible toggle is used', async () => {
    renderForm();

    await screen.findByLabelText('Email');
    expect(screen.getByRole('link', { name: 'Tạo tài khoản' })).toHaveAttribute(
      'href',
      '/register',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByText('Vui lòng nhập địa chỉ email hợp lệ.')).toBeInTheDocument();
    expect(screen.getByText('Vui lòng nhập mật khẩu.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-describedby', 'email-error');
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Mật khẩu')).toHaveAttribute('type', 'password');

    fireEvent.click(screen.getByRole('button', { name: 'Hiện mật khẩu' }));
    expect(screen.getByLabelText('Mật khẩu')).toHaveAttribute('type', 'text');
  });

  it('normalizes the login payload, disables submission while loading, and redirects to a safe return path', async () => {
    searchParams.value = 'returnTo=%2Fsettings%2Fsecurity';
    let resolveLogin: ((value: Response) => void) | undefined;
    const loginResponse = new Promise<Response>((resolve) => {
      resolveLogin = resolve;
    });
    const fetcher = vi.fn<typeof fetch>((input) => {
      if (String(input).endsWith('/auth/login')) {
        return loginResponse;
      }

      return Promise.resolve(response(user));
    });
    vi.stubGlobal('fetch', fetcher);
    renderForm();

    await screen.findByLabelText('Email');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: ' Pilot@Example.COM ' } });
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'valid-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByRole('button', { name: 'Đang đăng nhập...' })).toBeDisabled();
    expect(resolveLogin).toBeDefined();
    resolveLogin?.(
      response({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        expiresIn: 900,
        tokenType: 'Bearer',
        user,
      }),
    );

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/settings/security'));
    const loginCall = fetcher.mock.calls.find(([input]) => String(input).endsWith('/auth/login'));
    expect(JSON.parse(String(loginCall?.[1]?.body))).toEqual({
      email: 'pilot@example.com',
      password: 'valid-password',
    });
  });

  it.each([
    ['INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.'],
    ['ACCOUNT_LOCKED', 'Tài khoản này đã bị khóa.'],
    ['ACCOUNT_ARCHIVED', 'Tài khoản này đã được lưu trữ.'],
  ])('shows a safe message for %s', async (code, message) => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(apiError(code)));
    renderForm();

    await screen.findByLabelText('Email');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'pilot@example.com' } });
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'valid-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('shows registration and password-change confirmations without exposing an app shell', async () => {
    searchParams.value = 'registered=1';
    renderForm();

    expect(await screen.findByRole('status')).toHaveTextContent('Tài khoản đã sẵn sàng.');
    expect(screen.queryByText('Không gian chuyến bay')).not.toBeInTheDocument();
  });

  it('redirects an already authenticated user to the safe return path', async () => {
    searchParams.value = 'returnTo=%2Fsettings%2Fsecurity';
    authTokenStorage.write({ accessToken: 'access-token', refreshToken: 'refresh-token' });
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(response(user)));
    renderForm();

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/settings/security'));
  });
});
