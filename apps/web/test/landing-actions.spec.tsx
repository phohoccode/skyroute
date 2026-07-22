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
    expect(screen.getByRole('status', { name: 'Checking session' })).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows login and registration to anonymous visitors', () => {
    auth.state = { status: 'anonymous' };
    render(<LandingActions />);
    expect(screen.getByRole('link', { name: /create account/i })).toHaveAttribute(
      'href',
      '/register',
    );
    expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/login');
  });

  it('shows role-specific destinations to authenticated users', () => {
    auth.state = { status: 'authenticated', user: { role: 'ADMIN' } };
    render(<LandingActions />);
    expect(screen.getByRole('link', { name: /open dashboard/i })).toHaveAttribute(
      'href',
      '/dashboard',
    );
    expect(screen.getByRole('link', { name: /administration/i })).toHaveAttribute('href', '/admin');
  });
});
