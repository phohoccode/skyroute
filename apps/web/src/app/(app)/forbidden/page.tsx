import type { Metadata } from 'next';

import { ForbiddenState } from '@web/features/errors/components/error-states';

export const metadata: Metadata = { title: 'Không có quyền truy cập' };

export default function ForbiddenPage() {
  return <ForbiddenState compact />;
}
