'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { AppShell } from '@web/components/shared/app-shell';
import { ProtectedRoute } from '@web/features/auth/components/auth-boundaries';

type ProtectedLayoutProps = Readonly<{
  children: ReactNode;
}>;

export default function ProtectedLayout({ children }: ProtectedLayoutProps) {
  const pathname = usePathname();

  return (
    <ProtectedRoute returnTo={pathname}>
      <AppShell>{children}</AppShell>
    </ProtectedRoute>
  );
}
