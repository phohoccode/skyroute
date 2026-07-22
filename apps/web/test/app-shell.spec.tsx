import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppShell } from '@web/components/shared/app-shell';
import { AuthProvider } from '@web/features/auth/providers/auth-provider';
import { authTokenStorage } from '@web/features/auth/storage/auth-token-storage';

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useRouter: () => ({ replace: vi.fn() }),
}));

function response(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json', 'x-correlation-id': 'test-correlation-id' },
  });
}

describe('AppShell', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://api.test';
    authTokenStorage.write({ accessToken: 'access-token', refreshToken: 'refresh-token' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders the navigation, user menu, main content, mobile menu, and local logout behavior', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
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
      )
      .mockResolvedValueOnce(response({ success: false }));
    vi.stubGlobal('fetch', fetcher);

    render(
      <AuthProvider>
        <AppShell>
          <p>Main workspace content</p>
        </AppShell>
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByText('SkyRoute Pilot')).toBeInTheDocument());
    expect(screen.getByText('Main workspace content')).toBeInTheDocument();
    expect(screen.getAllByText('Dashboard')).not.toHaveLength(0);
    expect(screen.getByText('pilot@example.com')).toBeInTheDocument();
    expect(screen.queryByText('access-token')).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Open navigation'));
    expect(screen.getByRole('dialog', { name: 'Workspace navigation' })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Workspace navigation' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Open navigation'));

    fireEvent.click(screen.getAllByRole('button', { name: 'Sign out' }).at(0)!);
    await waitFor(() => expect(authTokenStorage.read()).toBeNull());
    const logoutCall = fetcher.mock.calls.find(([input]) => String(input).endsWith('/auth/logout'));
    expect(logoutCall).toBeDefined();
    expect(new Headers(logoutCall?.[1]?.headers).get('authorization')).toBe('Bearer access-token');
  });
});
