'use client';

import { RouteErrorBoundary } from '@web/features/errors/components/route-error-boundary';

export default function WorkspaceError({
  error,
  reset,
}: Readonly<{ error: Error & { digest?: string }; reset(): void }>) {
  return <RouteErrorBoundary compact error={error} reset={reset} />;
}
