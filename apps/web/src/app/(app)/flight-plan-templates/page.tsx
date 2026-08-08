import type { Metadata } from 'next';

import { FlightPlanTemplateListPage } from '@web/features/flight-plan-templates/components/flight-plan-template-list-page';

export const metadata: Metadata = { title: 'Mẫu kế hoạch' };

export default function FlightPlanTemplatesRoute() {
  return <FlightPlanTemplateListPage />;
}
