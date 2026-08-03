import type { Metadata } from 'next';

import { AdminRestrictedZonesPage as RestrictedZonesFeaturePage } from '@web/features/admin/components/admin-restricted-zones-page';

export const metadata: Metadata = { title: 'Khu vực hạn chế' };

export default function AdminRestrictedZonesPage() {
  return <RestrictedZonesFeaturePage />;
}
