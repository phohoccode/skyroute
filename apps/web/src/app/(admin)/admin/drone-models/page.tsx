import type { Metadata } from 'next';

import { AdminDroneModelsPage as DroneModelsPage } from '@web/features/admin/components/admin-drone-models-page';

export const metadata: Metadata = { title: 'Mẫu drone' };

export default function AdminDroneModelsPage() {
  return <DroneModelsPage />;
}
