import type { Metadata } from 'next';

import { AdminSafetyRuleDetailPage } from '@web/features/admin/components/admin-safety-rule-detail-page';

export const metadata: Metadata = { title: 'Chi tiết quy tắc an toàn' };

export default async function SafetyRuleDetailRoute({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return <AdminSafetyRuleDetailPage ruleSetId={id} />;
}
