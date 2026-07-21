import { FlightLogDetailPage } from '@web/features/flight-logs/components/flight-log-detail-page';

export default async function FlightLogDetailRoute({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return <FlightLogDetailPage id={id} />;
}
