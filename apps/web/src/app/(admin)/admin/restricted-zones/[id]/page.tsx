import type { Metadata } from 'next';

import { AdminRestrictedZoneDetailPage } from '@web/features/admin/components/admin-restricted-zone-detail-page';

export const metadata: Metadata = { title: 'Chi tiết khu vực hạn chế' };

export default async function AdminRestrictedZoneDetailRoute({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return <AdminRestrictedZoneDetailPage zoneId={id} />;
}
