import { FlightPlanReportPage } from '@web/features/flight-plans/components/flight-plan-report-page';

export default async function FlightPlanReportRoute({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;

  return <FlightPlanReportPage planId={id} />;
}
