import { CircleUserRound, ShieldCheck } from 'lucide-react';

import {
  resolveStatusPresentation,
  type StatusPresentation,
} from '@web/components/status/status-presentation';

export const rolePresentations = {
  ADMIN: { icon: ShieldCheck, label: 'Quản trị viên', variant: 'info' },
  USER: { icon: CircleUserRound, label: 'Người dùng', variant: 'neutral' },
} satisfies Record<'ADMIN' | 'USER', StatusPresentation>;

export const getRolePresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(rolePresentations, status);
