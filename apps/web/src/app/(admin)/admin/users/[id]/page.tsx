import { AdminUserDetailPage } from '@web/features/admin/components/admin-user-detail-page';

export default async function AdminUserDetailRoute({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return <AdminUserDetailPage userId={id} />;
}
