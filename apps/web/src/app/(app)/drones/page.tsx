import type { Metadata } from 'next';

import { DroneManagementPage } from '@web/features/drones/components/drone-management-page';

export const metadata: Metadata = { title: 'Drone và pin' };

export default function DronesPage() {
  return <DroneManagementPage />;
}
