import type { Metadata } from 'next';

import { FlightLogDetailPage } from '@web/features/flight-logs/components/flight-log-detail-page';

export const metadata: Metadata = { title: 'Chi tiết nhật ký chuyến bay' };

export default async function FlightLogDetailRoute({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return <FlightLogDetailPage id={id} />;
}
