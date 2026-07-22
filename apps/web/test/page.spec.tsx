import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import HomePage, { metadata } from '@web/app/page';

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({ state: { status: 'anonymous' } }),
}));

describe('HomePage', () => {
  it('presents accurate product value, workflow, and public navigation', () => {
    const { container } = render(<HomePage />);

    expect(screen.getByRole('heading', { level: 1, name: 'SkyRoute' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'See what informed the plan' })).toBeInTheDocument();
    expect(screen.getByText('Build the route')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /create account/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /sign in/i }).length).toBeGreaterThan(0);
    expect(container.textContent).not.toMatch(
      /guaranteed safe|autopilot|legal approval|real-time/i,
    );
  });

  it('states operational responsibility and limitations in visible content', () => {
    render(<HomePage />);

    expect(
      screen.getByRole('heading', { name: 'Planning support, not flight approval' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/does not provide legal advice, aviation authority/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/not a guarantee that a flight is safe or legal/i)).toBeInTheDocument();
    expect(screen.getByText(/data may be incomplete, delayed, or outdated/i)).toBeInTheDocument();
  });

  it('exports descriptive landing metadata', () => {
    expect(metadata.title).toBe('Drone flight planning and risk assessment');
    expect(metadata.description).toMatch(/route, battery, restricted-zone, weather, terrain/i);
  });
});
