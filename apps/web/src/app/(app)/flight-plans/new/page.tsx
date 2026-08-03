import type { Metadata } from 'next';

import { FlightPlanWizard } from '@web/features/flight-plans/components/flight-plan-wizard';

export const metadata: Metadata = { title: 'Tạo kế hoạch bay' };

export default function NewFlightPlanPage() {
  return <FlightPlanWizard mode="create" />;
}
