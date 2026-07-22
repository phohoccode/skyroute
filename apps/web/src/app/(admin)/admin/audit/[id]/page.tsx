import { AdminAuditDetailPage } from '@web/features/admin/components/admin-audit-detail-page';

export default async function AdminAuditDetailRoute({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return <AdminAuditDetailPage auditId={id} />;
}
