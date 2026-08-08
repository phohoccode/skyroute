import type { Metadata } from 'next';

import { FlightPlanWizard } from '@web/features/flight-plans/components/flight-plan-wizard';

export const metadata: Metadata = { title: 'Tạo kế hoạch từ mẫu' };

export default async function UseFlightPlanTemplateRoute({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return <FlightPlanWizard mode="template" templateId={id} />;
}
