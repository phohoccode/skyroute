import { AdminRestrictedZoneDetailPage } from '@web/features/admin/components/admin-restricted-zone-detail-page';

export default async function AdminRestrictedZoneDetailRoute({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return <AdminRestrictedZoneDetailPage zoneId={id} />;
}
