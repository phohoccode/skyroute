import { Archive, CheckCircle2, CircleUserRound, LockKeyhole, ShieldCheck } from 'lucide-react';

import {
  resolveStatusPresentation,
  type StatusPresentation,
} from '@web/components/status/status-presentation';

export const rolePresentations = {
  ADMIN: { icon: ShieldCheck, label: 'Quản trị viên', variant: 'info' },
  USER: { icon: CircleUserRound, label: 'Người dùng', variant: 'neutral' },
} satisfies Record<'ADMIN' | 'USER', StatusPresentation>;

export const accountStatusPresentations = {
  ACTIVE: { icon: CheckCircle2, label: 'Đang hoạt động', variant: 'success' },
  ARCHIVED: { icon: Archive, label: 'Đã lưu trữ', variant: 'inactive' },
  LOCKED: { icon: LockKeyhole, label: 'Đã khóa', variant: 'danger' },
} satisfies Record<'ACTIVE' | 'ARCHIVED' | 'LOCKED', StatusPresentation>;

export const getRolePresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(rolePresentations, status);

export const getAccountStatusPresentation = (status: string | null | undefined) =>
  resolveStatusPresentation(accountStatusPresentations, status);
