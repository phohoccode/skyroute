import type { Metadata } from 'next';

import { FlightPlanListPage } from '@web/features/flight-plans/components/flight-plan-list-page';

export const metadata: Metadata = { title: 'Kế hoạch bay' };

export default function FlightPlansPage() {
  return <FlightPlanListPage />;
}
