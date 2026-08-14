import { AdminTemplateModerationDetailPage } from '@web/features/admin/components/admin-template-moderation-detail-page';

export default async function Page({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return <AdminTemplateModerationDetailPage reportId={id} />;
}
