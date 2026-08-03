import type { Metadata } from 'next';

import { AdminAuditDetailPage } from '@web/features/admin/components/admin-audit-detail-page';

export const metadata: Metadata = { title: 'Chi tiết nhật ký kiểm toán' };

export default async function AdminAuditDetailRoute({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return <AdminAuditDetailPage auditId={id} />;
}
