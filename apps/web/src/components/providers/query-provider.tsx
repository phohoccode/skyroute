'use client';

import { environmentManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { normalizeUiError } from '@web/features/errors/normalize-ui-error';

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  const category = normalizeUiError(error).category;
  return (
    (category === 'NETWORK' || category === 'SERVER' || category === 'UNKNOWN') && failureCount < 2
  );
}

function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: shouldRetryQuery,
        staleTime: 60_000,
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined;

export function clearAdminQueryCache(): void {
  browserQueryClient?.removeQueries({ queryKey: ['admin'] });
}

export function clearProtectedQueryCache(): void {
  browserQueryClient?.removeQueries({
    predicate: (query) => query.queryKey[0] !== 'public',
  });
}

function getQueryClient(): QueryClient {
  if (environmentManager.isServer()) {
    return makeQueryClient();
  }

  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}

type QueryProviderProps = Readonly<{
  children: ReactNode;
}>;

export function QueryProvider({ children }: QueryProviderProps) {
  const queryClient = getQueryClient();

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
