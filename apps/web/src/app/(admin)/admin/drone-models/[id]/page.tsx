import type { Metadata } from 'next';

import { AdminDroneModelDetailPage } from '@web/features/admin/components/admin-drone-model-detail-page';

export const metadata: Metadata = { title: 'Chi tiết mẫu drone' };

export default async function AdminDroneModelDetailRoute({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return <AdminDroneModelDetailPage modelId={id} />;
}
