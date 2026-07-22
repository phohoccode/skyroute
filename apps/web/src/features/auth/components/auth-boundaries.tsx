'use client';

import { AlertCircle, LoaderCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { useAuth } from '../hooks/use-auth';
import type { UserRole } from '../types';

type ProtectedRouteProps = Readonly<{
  children: ReactNode;
  returnTo: string;
}>;

export function ProtectedRoute({ children, returnTo }: ProtectedRouteProps) {
  const { refreshSession, state } = useAuth();
  const router = useRouter();
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (state.status === 'unauthenticated') {
      router.replace(
        state.reason === 'PASSWORD_CHANGED'
          ? '/login?passwordChanged=1'
          : state.reason === 'SESSION_EXPIRED'
            ? `/login?sessionExpired=1&returnTo=${encodeURIComponent(returnTo)}`
            : `/login?returnTo=${encodeURIComponent(returnTo)}`,
      );
    }
  }, [returnTo, router, state]);

  if (state.status !== 'authenticated') {
    if (state.status === 'unavailable') {
      const message =
        state.reason === 'API_UNAVAILABLE'
          ? 'SkyRoute is temporarily unavailable. Your session was not removed.'
          : 'We could not restore your session. Check your connection and try again.';

      return (
        <main className="grid min-h-screen place-items-center bg-background p-6">
          <section className="max-w-sm text-center" role="alert">
            <AlertCircle aria-hidden="true" className="mx-auto size-5 text-destructive" />
            <h1 className="mt-3 text-lg font-semibold">Session check unavailable</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{message}</p>
            <button
              className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
              disabled={retrying}
              onClick={() => {
                setRetrying(true);
                void refreshSession().then(
                  () => setRetrying(false),
                  () => setRetrying(false),
                );
              }}
              type="button"
            >
              {retrying ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : null}
              {retrying ? 'Retrying...' : 'Try again'}
            </button>
          </section>
        </main>
      );
    }

    return (
      <main className="grid min-h-screen place-items-center bg-background p-6 text-sm text-muted-foreground">
        Checking your session...
      </main>
    );
  }

  return <>{children}</>;
}

type RoleBoundaryProps = Readonly<{
  allowedRoles: readonly UserRole[];
  children: ReactNode;
}>;

export function RoleBoundary({ allowedRoles, children }: RoleBoundaryProps) {
  const { state } = useAuth();
  const router = useRouter();
  const allowed = state.status === 'authenticated' && allowedRoles.includes(state.user.role);

  useEffect(() => {
    if (state.status === 'authenticated' && !allowed) router.replace('/dashboard');
  }, [allowed, router, state.status]);

  if (state.status !== 'authenticated') {
    return null;
  }

  if (!allowed) {
    return (
      <main className="grid min-h-[16rem] place-items-center p-6 text-center">
        <div>
          <h1 className="text-lg font-semibold">Access restricted</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Your account does not have access to this workspace.
          </p>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
