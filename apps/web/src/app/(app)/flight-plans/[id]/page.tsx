import { FlightPlanWizard } from '@web/features/flight-plans/components/flight-plan-wizard';

export default async function FlightPlanDetailPage({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return <FlightPlanWizard mode="edit" planId={id} />;
}
