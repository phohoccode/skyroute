import type { Metadata } from 'next';

import { AdminProviderStatusPage } from '@web/features/admin/components/admin-provider-status-page';

export const metadata: Metadata = { title: 'Tình trạng hệ thống' };

export default function AdminPage() {
  return <AdminProviderStatusPage />;
}
