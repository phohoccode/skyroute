'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { AdminShell } from '@web/features/admin/components/admin-shell';
import { ProtectedRoute, RoleBoundary } from '@web/features/auth/components/auth-boundaries';

export default function AdminLayout({ children }: Readonly<{ children: ReactNode }>) {
  const pathname = usePathname();

  return (
    <ProtectedRoute returnTo={pathname}>
      <RoleBoundary allowedRoles={['ADMIN']}>
        <AdminShell>{children}</AdminShell>
      </RoleBoundary>
    </ProtectedRoute>
  );
}
