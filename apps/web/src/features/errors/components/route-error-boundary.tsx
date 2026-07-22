'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

import { getErrorReference } from '../normalize-ui-error';
import { logClientError } from '../client-error-logging';
import { GenericErrorState } from './error-states';

type RouteError = Error & Readonly<{ digest?: string }>;

export function RouteErrorBoundary({
  compact = false,
  error,
  reset,
}: Readonly<{ compact?: boolean; error: RouteError; reset(): void }>) {
  const pathname = usePathname();
  const referenceId = getErrorReference(error);

  useEffect(() => {
    logClientError({ category: 'UNKNOWN', path: pathname, referenceId });
  }, [pathname, referenceId]);

  return <GenericErrorState compact={compact} onRetry={reset} referenceId={referenceId} />;
}
