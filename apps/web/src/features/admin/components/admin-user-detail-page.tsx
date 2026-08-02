'use client';

import { Archive, ArrowLeft, Lock, LockOpen } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminKeys,
  changeAdminUserStatus,
  getAdminErrorMessage,
  getAdminUser,
  type AdminUser,
} from '@web/features/admin/api/admin-api';
import {
  buttonClass,
  cautionButtonClass,
  destructiveButtonClass,
  formatDate,
  inputClass,
  primaryButtonClass,
  StatusBadge,
} from '@web/features/admin/components/admin-ui';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { QueryErrorState } from '@web/features/errors/components/error-states';
import { DetailSkeleton } from '@web/components/shared/loading-skeletons';
import { focusMainHeadingAfterDialogClose } from '@web/lib/focus';
import { StatusBadge as SemanticStatusBadge } from '@web/components/status/status-badge';
import { getRolePresentation } from '@web/components/status/access-status-presentations';

type Action = 'archive' | 'lock' | 'unlock';

export function AdminUserDetailPage({ userId }: Readonly<{ userId: string }>) {
  const { request, state } = useAuth();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<Action | null>(null);
  const [reasonCode, setReasonCode] = useState<'POLICY' | 'SECURITY' | 'REQUESTED' | 'OTHER'>(
    'POLICY',
  );
  const [note, setNote] = useState('');
  const user = useQuery({
    queryKey: adminKeys.user(userId),
    queryFn: () => getAdminUser(request, userId),
  });
  const mutation = useMutation({
    mutationFn: ({ action, value }: { action: Action; value: AdminUser }) =>
      changeAdminUserStatus(request, value, action, reasonCode, note),
    onSuccess: async (updated) => {
      queryClient.setQueryData(adminKeys.user(userId), updated);
      await queryClient.invalidateQueries({ queryKey: adminKeys.users() });
      setPending(null);
      focusMainHeadingAfterDialogClose();
      setNote('');
    },
  });
  if (state.status !== 'authenticated') return null;
  if (user.isLoading) return <DetailSkeleton label="Đang tải người dùng" />;
  if (user.isError)
    return (
      <QueryErrorState
        context="ADMIN"
        error={user.error}
        onRetry={() => void user.refetch()}
        resourceName="người dùng"
      />
    );
  const value = user.data;
  if (value === undefined) return <DetailSkeleton label="Đang tải người dùng" />;
  const self = value.id === state.user.id;
  return (
    <section>
      <Link className={buttonClass} href="/admin/users">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Người dùng
      </Link>
      <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">Người dùng #{value.id}</p>
          <h1 className="text-2xl font-semibold">{value.displayName}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{value.email}</p>
        </div>
        <StatusBadge status={value.status} />
      </div>
      <dl className="mt-6 grid gap-x-8 gap-y-5 border-y py-6 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <dt className="text-xs font-medium uppercase text-muted-foreground">Vai trò</dt>
          <dd className="mt-1">
            <SemanticStatusBadge presentation={getRolePresentation(value.role)} />
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase text-muted-foreground">Đã tạo</dt>
          <dd className="mt-1 text-sm">{formatDate(value.createdAt)}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase text-muted-foreground">Đã cập nhật</dt>
          <dd className="mt-1 text-sm">{formatDate(value.updatedAt)}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase text-muted-foreground">Đã lưu trữ</dt>
          <dd className="mt-1 text-sm">{formatDate(value.archivedAt)}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase text-muted-foreground">Phiên</dt>
          <dd className="mt-1 text-sm">
            Secret của phiên không bao giờ được hiển thị. Khóa hoặc lưu trữ sẽ thu hồi các phiên
            đang hoạt động.
          </dd>
        </div>
      </dl>
      <div className="mt-6 flex gap-2">
        {value.status === 'ACTIVE' ? (
          <button
            className={destructiveButtonClass}
            disabled={self}
            onClick={() => setPending('lock')}
          >
            <Lock aria-hidden="true" className="size-4" />
            Khóa
          </button>
        ) : value.status === 'LOCKED' ? (
          <button className={primaryButtonClass} onClick={() => setPending('unlock')}>
            <LockOpen aria-hidden="true" className="size-4" />
            Mở khóa
          </button>
        ) : null}
        {value.status !== 'ARCHIVED' ? (
          <button
            className={cautionButtonClass}
            disabled={self}
            onClick={() => setPending('archive')}
          >
            <Archive aria-hidden="true" className="size-4" />
            Lưu trữ
          </button>
        ) : null}
      </div>
      {self ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Bạn không thể khóa hoặc lưu trữ tài khoản của mình.
        </p>
      ) : null}
      {pending ? (
        <ConfirmationDialog
          actionLabel={
            pending === 'lock'
              ? 'Khóa người dùng'
              : pending === 'unlock'
                ? 'Mở khóa người dùng'
                : 'Lưu trữ người dùng'
          }
          description={
            pending === 'unlock'
              ? 'Khôi phục quyền truy cập tài khoản nhưng không khôi phục phiên đã thu hồi.'
              : 'Các phiên đang hoạt động sẽ bị thu hồi khi thay đổi thành công.'
          }
          intent={pending === 'unlock' ? 'default' : 'destructive'}
          onConfirm={() => mutation.mutate({ action: pending, value })}
          onOpenChange={(open) => !open && setPending(null)}
          open
          pending={mutation.isPending}
          pendingLabel={
            pending === 'lock'
              ? 'Đang khóa...'
              : pending === 'unlock'
                ? 'Đang mở khóa...'
                : 'Đang lưu trữ...'
          }
          title={`${pending === 'lock' ? 'Khóa' : pending === 'unlock' ? 'Mở khóa' : 'Lưu trữ'} ${value.displayName}?`}
        >
          <label className="block text-sm font-medium">
            Lý do
            <select
              className={`${inputClass} mt-1`}
              onChange={(event) => setReasonCode(event.target.value as typeof reasonCode)}
              value={reasonCode}
            >
              <option value="POLICY">Chính sách</option>
              <option value="SECURITY">Bảo mật</option>
              <option value="REQUESTED">Theo yêu cầu người dùng</option>
              <option value="OTHER">Khác</option>
            </select>
          </label>
          <label className="mt-4 block text-sm font-medium">
            Ghi chú (không bắt buộc)
            <textarea
              className="mt-1 min-h-24 w-full rounded-md border p-3"
              maxLength={500}
              onChange={(event) => setNote(event.target.value)}
              value={note}
            />
          </label>
          {mutation.isError ? (
            <p className="mt-3 text-sm text-destructive" role="alert">
              {getAdminErrorMessage(mutation.error)}
            </p>
          ) : null}
        </ConfirmationDialog>
      ) : null}
    </section>
  );
}
