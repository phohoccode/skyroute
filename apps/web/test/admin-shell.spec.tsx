import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AdminShell } from '@web/features/admin/components/admin-shell';

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/restricted-zones',
  useRouter: () => ({ replace: vi.fn() }),
}));

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({
    logout: vi.fn().mockResolvedValue(undefined),
    state: {
      status: 'authenticated',
      user: {
        displayName: 'Quản trị SkyRoute',
        email: 'admin@example.test',
        role: 'ADMIN',
      },
    },
  }),
}));

describe('AdminShell', () => {
  it('keeps navigation and header outside the independently scrolling main content', () => {
    render(
      <AdminShell>
        <div>Long administration content</div>
      </AdminShell>,
    );

    const root = screen.getByTestId('admin-shell');
    const rightColumn = screen.getByTestId('admin-shell-content');
    const main = document.querySelector<HTMLElement>('#admin-content');
    const sidebar = screen.getByRole('complementary');
    const navigation = screen.getByRole('navigation', {
      name: 'Điều hướng quản trị',
    });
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
  });

  it('retains the mobile drawer with independently scrolling navigation', () => {
    render(
      <AdminShell>
        <div>Administration content</div>
      </AdminShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Mở điều hướng quản trị' }));

    const dialog = screen.getByRole('dialog', { name: 'Điều hướng quản trị' });
    const drawer = dialog.querySelector('aside');
    const drawerNavigation = screen
      .getAllByRole('navigation', { name: 'Điều hướng quản trị' })
      .at(-1);

    expect(drawer).toHaveClass('h-full');
    expect(drawer).toHaveClass('motion-sheet-enter');
    expect(dialog.querySelector('button.absolute.inset-0')).toHaveClass('motion-backdrop-enter');
    expect(drawerNavigation).toHaveClass('min-h-0', 'flex-1', 'overflow-y-auto');
    expect(screen.getAllByText('Quay lại không gian làm việc')).toHaveLength(2);
  });
});
