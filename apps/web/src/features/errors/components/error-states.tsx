'use client';

import { useAuth } from '@web/features/auth/hooks/use-auth';

import { normalizeUiError } from '../normalize-ui-error';
import type { ErrorPageContext } from '../types';
import { PageErrorState } from './page-error-state';

export function ForbiddenState({ compact = false }: Readonly<{ compact?: boolean }>) {
  const { state } = useAuth();
  const isAdmin = state.status === 'authenticated' && state.user.role === 'ADMIN';

  return (
    <PageErrorState
      actions={[
        {
          href: isAdmin ? '/admin' : '/dashboard',
          label: isAdmin ? 'Go to Admin dashboard' : 'Go to Dashboard',
          type: 'link',
        },
        ...(isAdmin
          ? [{ href: '/dashboard', label: 'Back to workspace', type: 'link' as const }]
          : [{ href: '/flight-plans', label: 'View Flight Plans', type: 'link' as const }]),
      ]}
      code="403"
      compact={compact}
      description="Your account does not have permission to open this area. No protected content has been displayed."
      fallbackHref="/dashboard"
      title="Access forbidden"
    >
      {state.status === 'authenticated' ? (
        <p className="mt-3 text-xs text-muted-foreground">Signed in with role {state.user.role}.</p>
      ) : null}
    </PageErrorState>
  );
}

export function NotFoundState({
  compact = false,
  context = 'PUBLIC',
  resourceName,
}: Readonly<{
  compact?: boolean;
  context?: ErrorPageContext;
  resourceName?: string;
}>) {
  const { state } = useAuth();
  const authenticated = state.status === 'authenticated';
  const admin = context === 'ADMIN' && authenticated && state.user.role === 'ADMIN';
  const actions =
    context === 'ADMIN' && admin
      ? [
          { href: '/admin', label: 'Go to Admin dashboard', type: 'link' as const },
          { href: '/dashboard', label: 'Back to workspace', type: 'link' as const },
        ]
      : authenticated
        ? [
            { href: '/dashboard', label: 'Go to Dashboard', type: 'link' as const },
            { href: '/flight-plans', label: 'View Flight Plans', type: 'link' as const },
          ]
        : [
            { href: '/', label: 'Go home', type: 'link' as const },
            { href: '/login', label: 'Sign in', type: 'link' as const },
          ];

  return (
    <PageErrorState
      actions={actions}
      code="404"
      compact={compact}
      description={
        resourceName
          ? `We could not find this ${resourceName}. It may have moved or may not be available to your account.`
          : 'We could not find the page you requested. It may have moved or may no longer be available.'
      }
      fallbackHref={authenticated ? '/dashboard' : '/'}
      title={resourceName ? `${resourceName} not found` : 'Page not found'}
    />
  );
}

export function GenericErrorState({
  compact = false,
  onRetry,
  referenceId,
}: Readonly<{ compact?: boolean; onRetry(): void; referenceId?: string | null }>) {
  const { state } = useAuth();
  const authenticated = state.status === 'authenticated';
  return (
    <PageErrorState
      actions={[
        { label: 'Try again', onClick: onRetry, type: 'button' },
        {
          href: authenticated ? '/dashboard' : '/',
          label: authenticated ? 'Go to Dashboard' : 'Go home',
          type: 'link',
        },
      ]}
      code="500"
      compact={compact}
      description="SkyRoute could not complete this page. Try again, or return to a known page."
      fallbackHref={authenticated ? '/dashboard' : '/'}
      referenceId={referenceId}
      title="Something went wrong"
    />
  );
}

export function QueryErrorState({
  context = 'WORKSPACE',
  error,
  onRetry,
  resourceName,
}: Readonly<{
  context?: ErrorPageContext;
  error: unknown;
  onRetry(): void;
  resourceName: string;
}>) {
  const normalized = normalizeUiError(error);
  if (normalized.category === 'FORBIDDEN') return <ForbiddenState compact />;
  if (normalized.category === 'NOT_FOUND') {
    return <NotFoundState compact context={context} resourceName={resourceName} />;
  }
  return <GenericErrorState compact onRetry={onRetry} referenceId={normalized.referenceId} />;
}
