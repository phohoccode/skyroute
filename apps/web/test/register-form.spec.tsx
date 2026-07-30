import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RegisterForm } from '@web/features/auth/components/register-form';
import { AuthProvider } from '@web/features/auth/providers/auth-provider';
import { authTokenStorage } from '@web/features/auth/storage/auth-token-storage';

const replace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
}));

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
      path: '/auth/register',
    },
    409,
  );
}

function renderForm() {
  return render(
    <AuthProvider>
      <RegisterForm />
    </AuthProvider>,
  );
}

describe('RegisterForm', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://api.test';
    replace.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders labeled fields, placeholders, and only the password helper initially', async () => {
    renderForm();

    const displayName = await screen.findByLabelText('Tên hiển thị');
    const email = screen.getByLabelText('Email');
    const password = screen.getByLabelText('Mật khẩu');
    const confirmPassword = screen.getByLabelText('Xác nhận mật khẩu');

    expect(displayName).toHaveAccessibleName('Tên hiển thị');
    expect(email).toHaveAccessibleName('Email');
    expect(password).toHaveAccessibleName('Mật khẩu');
    expect(confirmPassword).toHaveAccessibleName('Xác nhận mật khẩu');
    expect(displayName).toHaveAttribute('placeholder', 'Ví dụ: Nguyễn Minh Anh');
    expect(email).toHaveAttribute('placeholder', 'tenban@example.com');
    expect(password).toHaveAttribute('placeholder', 'Nhập mật khẩu');
    expect(confirmPassword).toHaveAttribute('placeholder', 'Nhập lại mật khẩu');
    expect(displayName).not.toHaveAttribute('aria-invalid');
    expect(email).not.toHaveAttribute('aria-invalid');
    expect(confirmPassword).not.toHaveAttribute('aria-invalid');
    expect(document.querySelector('#display-name-error')).not.toBeInTheDocument();
    expect(document.querySelector('#email-error')).not.toBeInTheDocument();
    expect(document.querySelector('#confirm-password-error')).not.toBeInTheDocument();
    expect(screen.getByText(/Dùng từ 12 đến 128 ký tự/)).toHaveAttribute('id', 'password-feedback');
    expect(password).toHaveAttribute('aria-describedby', 'password-feedback');
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/login');
  });

  it('associates empty-submit errors and replaces the password helper in one feedback row', async () => {
    renderForm();

    const displayName = await screen.findByLabelText('Tên hiển thị');
    const email = screen.getByLabelText('Email');
    const password = screen.getByLabelText('Mật khẩu');
    const confirmPassword = screen.getByLabelText('Xác nhận mật khẩu');

    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    expect(await screen.findByText('Vui lòng nhập tên hiển thị.')).toHaveAttribute(
      'id',
      'display-name-error',
    );
    expect(screen.getByText('Vui lòng nhập địa chỉ email hợp lệ.')).toHaveAttribute(
      'id',
      'email-error',
    );
    expect(screen.getByText('Mật khẩu phải có ít nhất 12 ký tự.')).toHaveAttribute(
      'id',
      'password-feedback',
    );
    expect(screen.getByText('Vui lòng xác nhận mật khẩu.')).toHaveAttribute(
      'id',
      'confirm-password-error',
    );
    expect(screen.queryByText(/Dùng từ 12 đến 128 ký tự/)).not.toBeInTheDocument();

    expect(displayName).toHaveAttribute('aria-invalid', 'true');
    expect(displayName).toHaveAttribute('aria-describedby', 'display-name-error');
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAttribute('aria-describedby', 'email-error');
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveAttribute('aria-describedby', 'password-feedback');
    expect(confirmPassword).toHaveAttribute('aria-invalid', 'true');
    expect(confirmPassword).toHaveAttribute('aria-describedby', 'confirm-password-error');
    expect(document.querySelector('#password-feedback')).toHaveAttribute('role', 'alert');

    expect(displayName).toHaveAttribute('placeholder', 'Ví dụ: Nguyễn Minh Anh');
    expect(email).toHaveAttribute('placeholder', 'tenban@example.com');
    expect(password).toHaveAttribute('placeholder', 'Nhập mật khẩu');
    expect(confirmPassword).toHaveAttribute('placeholder', 'Nhập lại mật khẩu');
  });

  it('restores the password helper when the password becomes valid after an error', async () => {
    renderForm();

    const password = await screen.findByLabelText('Mật khẩu');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));
    expect(await screen.findByText('Mật khẩu phải có ít nhất 12 ký tự.')).toBeInTheDocument();

    fireEvent.change(password, { target: { value: 'a-safe-password' } });

    await waitFor(() =>
      expect(screen.getByText(/Dùng từ 12 đến 128 ký tự/)).toHaveAttribute(
        'id',
        'password-feedback',
      ),
    );
    expect(screen.queryByText('Mật khẩu phải có ít nhất 12 ký tự.')).not.toBeInTheDocument();
    expect(document.querySelector('#password-feedback')).not.toHaveAttribute('role');
  });

  it('validates password confirmation before submitting', async () => {
    renderForm();

    await screen.findByLabelText('Tên hiển thị');
    fireEvent.change(screen.getByLabelText('Tên hiển thị'), { target: { value: 'Pilot' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'pilot@example.com' } });
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'a-safe-password' } });
    fireEvent.change(screen.getByLabelText('Xác nhận mật khẩu'), {
      target: { value: 'another-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    expect(await screen.findByText('Mật khẩu xác nhận không khớp.')).toBeInTheDocument();
    expect(screen.getByLabelText('Xác nhận mật khẩu')).toHaveAttribute(
      'aria-describedby',
      'confirm-password-error',
    );
  });

  it('controls the two password visibility states independently', async () => {
    renderForm();

    const password = await screen.findByLabelText('Mật khẩu');
    const confirmation = screen.getByLabelText('Xác nhận mật khẩu');
    const toggles = screen.getAllByRole('button', { name: 'Hiện mật khẩu' });

    expect(password).toHaveAttribute('type', 'password');
    expect(confirmation).toHaveAttribute('type', 'password');

    fireEvent.click(toggles[0]);
    expect(password).toHaveAttribute('type', 'text');
    expect(confirmation).toHaveAttribute('type', 'password');

    fireEvent.click(toggles[1]);
    expect(password).toHaveAttribute('type', 'text');
    expect(confirmation).toHaveAttribute('type', 'text');
  });

  it('submits only the backend register payload and redirects to login after success', async () => {
    let resolveRegister: ((value: Response) => void) | undefined;
    const registerResponse = new Promise<Response>((resolve) => {
      resolveRegister = resolve;
    });
    const fetcher = vi.fn<typeof fetch>().mockReturnValue(registerResponse);
    vi.stubGlobal('fetch', fetcher);
    renderForm();

    await screen.findByLabelText('Tên hiển thị');
    fireEvent.change(screen.getByLabelText('Tên hiển thị'), {
      target: { value: ' SkyRoute Pilot ' },
    });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: ' Pilot@Example.COM ' } });
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'a-safe-password' } });
    fireEvent.change(screen.getByLabelText('Xác nhận mật khẩu'), {
      target: { value: 'a-safe-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    expect(await screen.findByRole('button', { name: 'Đang tạo tài khoản...' })).toBeDisabled();
    expect(resolveRegister).toBeDefined();
    resolveRegister?.(response({ id: '1' }, 201));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login?registered=1'));
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      displayName: 'SkyRoute Pilot',
      email: 'pilot@example.com',
      password: 'a-safe-password',
    });
    expect(String(fetcher.mock.calls[0][1]?.body)).not.toContain('confirmPassword');
  });

  it('maps duplicate email errors without displaying backend details', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(apiError('EMAIL_ALREADY_EXISTS')),
    );
    renderForm();

    await screen.findByLabelText('Tên hiển thị');
    fireEvent.change(screen.getByLabelText('Tên hiển thị'), { target: { value: 'Pilot' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'pilot@example.com' } });
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'a-safe-password' } });
    fireEvent.change(screen.getByLabelText('Xác nhận mật khẩu'), {
      target: { value: 'a-safe-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Đã có tài khoản sử dụng email này.',
    );
  });

  it('redirects an already authenticated user to the dashboard', async () => {
    authTokenStorage.write({ accessToken: 'access-token', refreshToken: 'refresh-token' });
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        response({
          id: '1',
          email: 'pilot@example.com',
          displayName: 'SkyRoute Pilot',
          role: 'USER',
          status: 'ACTIVE',
          lastLoginAt: null,
          createdAt: '2026-07-19T00:00:00.000Z',
          updatedAt: '2026-07-19T00:00:00.000Z',
        }),
      ),
    );
    renderForm();

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard'));
  });
});
