import type { Metadata } from 'next';

import { FlightLogListPage } from '@web/features/flight-logs/components/flight-log-list-page';

export const metadata: Metadata = { title: 'Nhật ký chuyến bay' };

export default async function FlightLogsPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ upload?: string }> }>) {
  const parameters = await searchParams;
  return <FlightLogListPage initialEditor={parameters.upload === '1' ? 'upload' : null} />;
}
