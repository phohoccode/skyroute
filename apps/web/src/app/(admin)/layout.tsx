import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { AdminLayoutClient } from '@web/features/admin/components/admin-layout-client';
import { noIndexRobots } from '@web/lib/site-config';

export const metadata: Metadata = {
  description: 'Khu vực quản trị riêng tư của SkyRoute.',
  openGraph: null,
  robots: noIndexRobots,
  title: {
    default: 'Quản trị',
    template: '%s | Quản trị SkyRoute',
  },
  twitter: null,
};

export default function AdminLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <AdminLayoutClient>{children}</AdminLayoutClient>;
}
