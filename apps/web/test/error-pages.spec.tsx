import { fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import RouteErrorPage from '@web/app/error';
import GlobalError from '@web/app/global-error';
import RootNotFound from '@web/app/not-found';
import { ApiClientError } from '@web/features/auth/api/api-client';
import type { AuthState, CurrentUser } from '@web/features/auth/types';
import { ForbiddenState, QueryErrorState } from '@web/features/errors/components/error-states';
import { PageErrorState } from '@web/features/errors/components/page-error-state';

const back = vi.fn();
const replace = vi.fn();
const admin: CurrentUser = {
  createdAt: '2026-07-22T00:00:00.000Z',
  displayName: 'Admin',
  email: 'admin@example.test',
  id: '1',
  lastLoginAt: null,
  role: 'ADMIN',
  status: 'ACTIVE',
  updatedAt: '2026-07-22T00:00:00.000Z',
};
let authState: AuthState = { status: 'unauthenticated', user: null };

vi.mock('next/navigation', () => ({
  usePathname: () => '/flight-plans/404',
  useRouter: () => ({ back, replace }),
}));

vi.mock('@web/features/auth/hooks/use-auth', () => ({
  useAuth: () => ({ state: authState }),
}));

describe('shared error pages', () => {
  beforeEach(() => {
    authState = { status: 'unauthenticated', user: null };
    back.mockReset();
    replace.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('renders an accessible 403 with role-aware actions and no protected details', () => {
    authState = { status: 'authenticated', user: { ...admin, role: 'USER' } };
    render(<ForbiddenState />);

    expect(screen.getByRole('heading', { level: 1, name: 'Access forbidden' })).toHaveFocus();
    expect(screen.getByText('Error 403')).toBeInTheDocument();
    expect(screen.getByText('Signed in with role USER.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Go to Dashboard/ })).toHaveAttribute(
      'href',
      '/dashboard',
    );
    expect(screen.queryByRole('link', { name: /Admin dashboard/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/expected role|authorization policy/i)).not.toBeInTheDocument();
  });

  it('gives Admin a safe Admin action and renders compact layout without horizontal text risk', () => {
    authState = { status: 'authenticated', user: admin };
    const { container } = render(<ForbiddenState compact />);
    expect(screen.getByRole('link', { name: /Go to Admin dashboard/ })).toHaveAttribute(
      'href',
      '/admin',
    );
    expect(container.querySelector('main')).toHaveClass('min-h-[24rem]');
  });

  it('renders anonymous and authenticated root 404 actions from the same state component', () => {
    const anonymousView = render(<RootNotFound />);
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Go home/ })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: /Sign in/ })).toHaveAttribute('href', '/login');
    anonymousView.unmount();

    authState = { status: 'authenticated', user: admin };
    render(<RootNotFound />);
    expect(screen.getByRole('link', { name: /Go to Dashboard/ })).toHaveAttribute(
      'href',
      '/dashboard',
    );
  });

  it('maps deterministic detail 404 without retry and server errors with retry', () => {
    const retry = vi.fn();
    const notFound = render(
      <QueryErrorState
        context="ADMIN"
        error={
          new ApiClientError('raw resource name', {
            code: 'NOT_FOUND',
            correlationId: 'request-404',
            status: 404,
          })
        }
        onRetry={retry}
        resourceName="audit event"
      />,
    );
    expect(screen.getByRole('heading', { name: 'audit event not found' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /try again|retry/i })).not.toBeInTheDocument();
    expect(screen.queryByText('raw resource name')).not.toBeInTheDocument();
    notFound.unmount();

    render(
      <QueryErrorState
        error={
          new ApiClientError('database connection detail', {
            code: 'INTERNAL_SERVER_ERROR',
            correlationId: 'request-500',
            status: 500,
          })
        }
        onRetry={retry}
        resourceName="flight plan"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }));
    expect(retry).toHaveBeenCalledOnce();
    expect(screen.getByText(/request-500/)).toBeInTheDocument();
    expect(screen.queryByText('database connection detail')).not.toBeInTheDocument();
  });

  it('renders a route boundary with a safe digest and calls reset without leaking raw errors', () => {
    const reset = vi.fn();
    const error = Object.assign(new Error('SQL password and stack detail'), {
      digest: 'safe:digest-12<script>',
      stack: 'secret stack trace',
    });
    render(<RouteErrorPage error={error} reset={reset} />);

    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toHaveFocus();
    expect(screen.getByText(/safe:digest-12script/)).toBeInTheDocument();
    expect(screen.queryByText(/SQL password|secret stack/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(reset).toHaveBeenCalledOnce();
    expect(replace).toHaveBeenCalledWith('/');
  });

  it('keeps global fallback independent of application providers and renders html/body contract', () => {
    const markup = renderToStaticMarkup(
      <GlobalError
        error={Object.assign(new Error('raw startup failure'), { digest: 'global:digest-1' })}
        reset={() => undefined}
      />,
    );
    expect(markup).toContain('<html lang="en">');
    expect(markup).toContain('<body>');
    expect(markup).toContain('SkyRoute could not start');
    expect(markup).toContain('global:digest-1');
    expect(markup).not.toContain('raw startup failure');
  });

  it('supports long safe copy, a wrapped reference, and exactly one h1', () => {
    render(
      <PageErrorState
        code="500"
        description={'Long safe description '.repeat(30)}
        referenceId={'reference-'.repeat(30)}
        showBack={false}
        title="Something went wrong"
      />,
    );
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByText(/reference-reference/).parentElement).toHaveClass('break-all');
  });
});
