import type { Metadata } from 'next';

import { AdminSafetyRulesPage as SafetyRulesFeaturePage } from '@web/features/admin/components/admin-safety-rules-page';

export const metadata: Metadata = { title: 'Quy tắc an toàn' };

export default function AdminSafetyRulesPage() {
  return <SafetyRulesFeaturePage />;
}
