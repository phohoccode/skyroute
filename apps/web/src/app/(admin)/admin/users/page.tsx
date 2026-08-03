import type { Metadata } from 'next';

import { AdminUsersPage } from '@web/features/admin/components/admin-users-page';

export const metadata: Metadata = { title: 'Người dùng' };

export default function UsersPage() {
  return <AdminUsersPage />;
}
