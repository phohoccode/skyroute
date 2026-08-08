import type { Metadata } from 'next';

import { FlightPlanTemplateDetailPage } from '@web/features/flight-plan-templates/components/flight-plan-template-detail-page';

export const metadata: Metadata = { title: 'Chi tiết mẫu kế hoạch' };

export default async function FlightPlanTemplateDetailRoute({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return <FlightPlanTemplateDetailPage templateId={id} />;
}
