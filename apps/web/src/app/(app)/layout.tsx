import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { WorkspaceLayoutClient } from '@web/components/shared/workspace-layout-client';
import { noIndexRobots } from '@web/lib/site-config';

export const metadata: Metadata = {
  description: 'Không gian lập kế hoạch và quản lý chuyến bay riêng tư của SkyRoute.',
  openGraph: null,
  robots: noIndexRobots,
  title: 'Không gian làm việc',
  twitter: null,
};

type ProtectedLayoutProps = Readonly<{
  children: ReactNode;
}>;

export default function ProtectedLayout({ children }: ProtectedLayoutProps) {
  return <WorkspaceLayoutClient>{children}</WorkspaceLayoutClient>;
}
