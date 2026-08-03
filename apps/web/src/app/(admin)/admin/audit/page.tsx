import type { Metadata } from 'next';

import { AdminAuditPage } from '@web/features/admin/components/admin-audit-page';

export const metadata: Metadata = { title: 'Nhật ký kiểm toán' };

export default function AdminAuditRoute() {
  return <AdminAuditPage />;
}
