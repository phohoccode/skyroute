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
    expect(screen.getAllByText('Tổng quan')).not.toHaveLength(0);
    expect(screen.getByText('pilot@example.com')).toBeInTheDocument();
    expect(screen.getByText('Người dùng')).toBeInTheDocument();
    expect(screen.queryByText('access-token')).not.toBeInTheDocument();

    const root = screen.getByTestId('workspace-shell');
    const rightColumn = screen.getByTestId('workspace-shell-content');
    const main = document.querySelector<HTMLElement>('#workspace-content');
    const sidebar = screen.getByRole('complementary');
    const navigation = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    const header = rightColumn.querySelector('header');
    const footer = sidebar.querySelector('footer');

    expect(root).toHaveClass('flex', 'h-screen', 'overflow-hidden');
    expect(rightColumn).toHaveClass('flex', 'min-h-0', 'min-w-0', 'flex-1', 'flex-col');
    expect(main).not.toBeNull();
    expect(main).toHaveClass('min-h-0', 'flex-1', 'overflow-y-auto');
    expect(header).toHaveClass('shrink-0');
    expect(sidebar).toHaveClass('h-full', 'w-60', 'shrink-0');
    expect(navigation).toHaveClass('min-h-0', 'flex-1', 'overflow-y-auto');
    expect(footer).toHaveClass('shrink-0');
    expect(main).not.toContainElement(sidebar);
    expect(rightColumn).not.toContainElement(sidebar);

    fireEvent.click(screen.getByLabelText('Mở điều hướng'));
    const mobileDialog = screen.getByRole('dialog', {
      name: 'Điều hướng không gian làm việc',
    });
    expect(mobileDialog).toBeInTheDocument();
    expect(mobileDialog).toHaveClass('ui-sheet-content');
    expect(document.querySelector('.ui-dialog-overlay')).toHaveAttribute('data-state', 'open');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(
      screen.queryByRole('dialog', { name: 'Điều hướng không gian làm việc' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Mở điều hướng'));

    fireEvent.click(screen.getAllByRole('button', { name: 'Đăng xuất' }).at(0)!);
    await waitFor(() => expect(authTokenStorage.read()).toBeNull());
    const logoutCall = fetcher.mock.calls.find(([input]) => String(input).endsWith('/auth/logout'));
    expect(logoutCall).toBeDefined();
    expect(new Headers(logoutCall?.[1]?.headers).get('authorization')).toBe('Bearer access-token');
  });
});
