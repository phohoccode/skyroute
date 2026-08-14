import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LandingActions } from '@web/features/landing/components/landing-actions';

const auth = vi.hoisted(() => ({ state: { status: 'loading' } as Record<string, unknown> }));

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({ state: auth.state }),
}));

describe('LandingActions', () => {
  beforeEach(() => {
    auth.state = { status: 'loading' };
  });

  it('reserves space without flashing anonymous actions while auth loads', () => {
    render(<LandingActions />);
    expect(screen.getByRole('status', { name: 'Đang kiểm tra phiên' })).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows login and registration to anonymous visitors', () => {
    auth.state = { status: 'anonymous' };
    render(<LandingActions />);
    expect(screen.getByRole('link', { name: /tạo tài khoản/i })).toHaveAttribute(
      'href',
      '/register',
    );
    expect(screen.getByRole('link', { name: /đăng nhập/i })).toHaveAttribute('href', '/login');
  });

  it('shows role-specific destinations to authenticated users', () => {
    auth.state = { status: 'authenticated', user: { role: 'ADMIN' } };
    render(<LandingActions />);
    expect(screen.getByRole('link', { name: /mở trang tổng quan/i })).toHaveAttribute(
      'href',
      '/dashboard',
    );
    expect(screen.getByRole('link', { name: /quản trị/i })).toHaveAttribute('href', '/admin');
  });
});
