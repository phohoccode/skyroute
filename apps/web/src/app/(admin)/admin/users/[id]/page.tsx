import type { Metadata } from 'next';

import { AdminUserDetailPage } from '@web/features/admin/components/admin-user-detail-page';

export const metadata: Metadata = { title: 'Chi tiết người dùng' };

export default async function AdminUserDetailRoute({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return <AdminUserDetailPage userId={id} />;
}
