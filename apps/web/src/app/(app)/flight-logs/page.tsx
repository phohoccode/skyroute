import { FlightLogListPage } from '@web/features/flight-logs/components/flight-log-list-page';

export default async function FlightLogsPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ upload?: string }> }>) {
  const parameters = await searchParams;
  return <FlightLogListPage initialEditor={parameters.upload === '1' ? 'upload' : null} />;
}
