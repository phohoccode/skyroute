'use client';

import { RouteErrorBoundary } from '@web/features/errors/components/route-error-boundary';

export default function ErrorPage({
  error,
  reset,
}: Readonly<{ error: Error & { digest?: string }; reset(): void }>) {
  return <RouteErrorBoundary error={error} reset={reset} />;
}
