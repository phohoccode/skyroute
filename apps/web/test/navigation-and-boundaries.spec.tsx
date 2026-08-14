import { render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProtectedRoute, RoleBoundary } from '@web/features/auth/components/auth-boundaries';
import { AuthProvider } from '@web/features/auth/providers/auth-provider';
import { authTokenStorage } from '@web/features/auth/storage/auth-token-storage';
import {
  getAnonymousNavigation,
  getNavigationForRole,
  isNavigationItemActive,
  navigationItems,
} from '@web/features/navigation/navigation';
import type { CurrentUser } from '@web/features/auth/types';

const replace = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useRouter: () => ({ back: vi.fn(), replace }),
  useSearchParams: () => new URLSearchParams(),
}));

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'x-correlation-id': 'test-correlation-id' },
  });
}

function authenticatedUser(role: CurrentUser['role']): CurrentUser {
  return {
    id: role === 'ADMIN' ? '2' : '1',
    email: `${role.toLowerCase()}@example.com`,
    displayName: role === 'ADMIN' ? 'Quản trị SkyRoute' : 'SkyRoute Pilot',
    role,
    status: 'ACTIVE',
    lastLoginAt: null,
    createdAt: '2026-07-19T00:00:00.000Z',
    updatedAt: '2026-07-19T00:00:00.000Z',
  };
}

function renderWithAuth(children: ReactNode, role: CurrentUser['role']) {
  authTokenStorage.write({ accessToken: 'access-token', refreshToken: 'refresh-token' });
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockResolvedValue(response(authenticatedUser(role))),
  );

  return render(<AuthProvider>{children}</AuthProvider>);
}

function AdminRouteFixture() {
  return (
    <ProtectedRoute returnTo="/admin/fixture">
      <RoleBoundary allowedRoles={['ADMIN']}>
        <p>Administrative fixture</p>
      </RoleBoundary>
    </ProtectedRoute>
  );
}

describe('navigation and route boundaries', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    process.env.NEXT_PUBLIC_API_BASE_URL = 'http://api.test';
    replace.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('exposes only routes that exist for each currently supported role', () => {
    expect(getNavigationForRole('USER').map((item) => item.href)).toEqual([
      '/',
      '/dashboard',
      '/flight-plans',
      '/flight-plan-templates',
      '/drones',
      '/flight-logs',
      '/settings/security',
    ]);
    expect(getNavigationForRole('ADMIN').map((item) => item.href)).toEqual([
      '/',
      '/dashboard',
      '/flight-plans',
      '/flight-plan-templates',
      '/drones',
      '/flight-logs',
      '/settings/security',
      '/admin',
      '/admin/users',
      '/admin/drone-models',
      '/admin/restricted-zones',
      '/admin/safety-rules',
      '/admin/flight-plan-template-moderation',
      '/admin/audit',
    ]);
    expect(getAnonymousNavigation().map((item) => item.href)).toEqual(['/login', '/register']);
    expect(new Set(navigationItems.map((item) => item.id)).size).toBe(navigationItems.length);
    expect(new Set(navigationItems.map((item) => item.href)).size).toBe(navigationItems.length);
  });

  it('matches list/detail routes without making parent dashboards active everywhere', () => {
    const flightPlans = navigationItems.find((item) => item.id === 'flight-plans');
    const dashboard = navigationItems.find((item) => item.id === 'dashboard');
    const adminOverview = navigationItems.find((item) => item.id === 'admin-overview');
    const audit = navigationItems.find((item) => item.id === 'admin-audit');
    expect(flightPlans && isNavigationItemActive(flightPlans, '/flight-plans/12')).toBe(true);
    expect(dashboard && isNavigationItemActive(dashboard, '/drones')).toBe(false);
    expect(adminOverview && isNavigationItemActive(adminOverview, '/admin/users')).toBe(false);
    expect(audit && isNavigationItemActive(audit, '/admin/audit/44')).toBe(true);
  });

  it('does not render protected content while the user is unauthenticated and redirects safely', async () => {
    render(
      <AuthProvider>
        <ProtectedRoute returnTo="/dashboard">
          <p>Protected content</p>
        </ProtectedRoute>
      </AuthProvider>,
    );

    expect(screen.queryByText('Protected content')).not.toBeInTheDocument();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login?returnTo=%2Fdashboard'));
  });

  it('redirects an invalid refresh session to login with a safe return path and status message', async () => {
    authTokenStorage.write({ accessToken: 'expired-access', refreshToken: 'revoked-refresh' });
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(response({ success: false }, 401))
        .mockResolvedValueOnce(
          response(
            {
              success: false,
              error: {
                code: 'REFRESH_TOKEN_REVOKED',
                message: 'Request rejected',
                details: [],
                correlationId: 'test-correlation-id',
              },
              timestamp: '2026-07-19T00:00:00.000Z',
              path: '/auth/refresh',
            },
            401,
          ),
        ),
    );

    render(
      <AuthProvider>
        <ProtectedRoute returnTo="/settings/security">
          <p>Protected content</p>
        </ProtectedRoute>
      </AuthProvider>,
    );

    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(
        '/login?sessionExpired=1&returnTo=%2Fsettings%2Fsecurity',
      ),
    );
    expect(authTokenStorage.read()).toBeNull();
  });

  it('renders protected content after session restoration', async () => {
    renderWithAuth(
      <ProtectedRoute returnTo="/dashboard">
        <p>Protected content</p>
      </ProtectedRoute>,
      'USER',
    );

    await waitFor(() => expect(screen.getByText('Protected content')).toBeInTheDocument());
  });

  it('blocks a User from an Admin-only direct URL without rendering its content', async () => {
    const userView = renderWithAuth(<AdminRouteFixture />, 'USER');
    await waitFor(() => expect(screen.getByText('Không có quyền truy cập')).toBeInTheDocument());
    expect(screen.queryByText('Administrative fixture')).not.toBeInTheDocument();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/forbidden'));
    userView.unmount();

    window.sessionStorage.clear();
    renderWithAuth(<AdminRouteFixture />, 'ADMIN');
    await waitFor(() => expect(screen.getByText('Administrative fixture')).toBeInTheDocument());
  });

  it('does not flash Admin-only content while a direct Admin URL is loading', () => {
    render(
      <AuthProvider>
        <AdminRouteFixture />
      </AuthProvider>,
    );

    expect(screen.queryByText('Administrative fixture')).not.toBeInTheDocument();
    expect(screen.getByText('Đang kiểm tra phiên...')).toBeInTheDocument();
  });

  it('redirects an unauthenticated direct Admin URL with a safe internal return path', async () => {
    render(
      <AuthProvider>
        <AdminRouteFixture />
      </AuthProvider>,
    );

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login?returnTo=%2Fadmin%2Ffixture'));
    expect(screen.queryByText('Administrative fixture')).not.toBeInTheDocument();
  });
});
