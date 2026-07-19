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

  it('validates password confirmation before submitting', async () => {
    renderForm();

    await screen.findByLabelText('Display name');
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Pilot' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'pilot@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'a-safe-password' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'another-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Passwords do not match.')).toBeInTheDocument();
  });

  it('submits only the backend register payload and redirects to login after success', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response({ id: '1' }, 201));
    vi.stubGlobal('fetch', fetcher);
    renderForm();

    await screen.findByLabelText('Display name');
    fireEvent.change(screen.getByLabelText('Display name'), {
      target: { value: ' SkyRoute Pilot ' },
    });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: ' Pilot@Example.COM ' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'a-safe-password' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'a-safe-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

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

    await screen.findByLabelText('Display name');
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Pilot' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'pilot@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'a-safe-password' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'a-safe-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'An account with this email already exists.',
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
