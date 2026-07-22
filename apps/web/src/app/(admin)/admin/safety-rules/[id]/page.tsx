import { AdminSafetyRuleDetailPage } from '@web/features/admin/components/admin-safety-rule-detail-page';

export default async function SafetyRuleDetailRoute({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return <AdminSafetyRuleDetailPage ruleSetId={id} />;
}
