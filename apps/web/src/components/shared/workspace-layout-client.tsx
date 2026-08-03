'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { AppShell } from '@web/components/shared/app-shell';
import { ProtectedRoute } from '@web/features/auth/components/auth-boundaries';

export function WorkspaceLayoutClient({ children }: Readonly<{ children: ReactNode }>) {
  const pathname = usePathname();

  return (
    <ProtectedRoute returnTo={pathname}>
      <AppShell>{children}</AppShell>
    </ProtectedRoute>
  );
}
