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
  fireEvent.change(screen.getByLabelText('Current password'), {
    target: { value: 'current-password' },
  });
  fireEvent.change(screen.getByLabelText('New password'), {
    target: { value: 'a-new-safe-password' },
  });
  fireEvent.change(screen.getByLabelText('Confirm new password'), {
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

    await waitFor(() => expect(screen.getByLabelText('Current password')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Current password'), {
      target: { value: 'current-password' },
    });
    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'a-new-safe-password' },
    });
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'different-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByText('New passwords do not match.')).toBeInTheDocument();
  });

  it('clears tokens and redirects to login after a successful password change', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(user))
      .mockResolvedValueOnce(response({ success: true }));
    vi.stubGlobal('fetch', fetcher);
    renderForm();

    await waitFor(() => expect(screen.getByLabelText('Current password')).toBeInTheDocument());
    fillValidForm();
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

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

  it.each([
    ['INVALID_CURRENT_PASSWORD', 'Your current password is incorrect.'],
    [
      'PASSWORD_REUSE_NOT_ALLOWED',
      'Your new password must be different from your current password.',
    ],
    ['ACCOUNT_LOCKED', 'This account is locked.'],
    ['ACCOUNT_ARCHIVED', 'This account is archived.'],
    ['INVALID_ACCESS_TOKEN', 'Your session has expired. Please sign in again.'],
  ])('maps %s to a safe message', async (code, message) => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(user))
      .mockResolvedValueOnce(apiError(code));
    vi.stubGlobal('fetch', fetcher);
    renderForm();

    await waitFor(() => expect(screen.getByLabelText('Current password')).toBeInTheDocument());
    fillValidForm();
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });
});
