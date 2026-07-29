'use client';

import { useAuth } from '@web/features/auth/hooks/use-auth';
import { StatusBadge } from '@web/components/status/status-badge';
import { getRolePresentation } from '@web/components/status/access-status-presentations';

import { normalizeUiError } from '../normalize-ui-error';
import type { ErrorPageContext } from '../types';
import { PageErrorState } from './page-error-state';

export function ForbiddenState({ compact = false }: Readonly<{ compact?: boolean }>) {
  const { state } = useAuth();
  const isAdmin = state.status === 'authenticated' && state.user.role === 'ADMIN';

  return (
    <PageErrorState
      actions={[
        {
          href: isAdmin ? '/admin' : '/dashboard',
          label: isAdmin ? 'Đến trang quản trị' : 'Đến trang tổng quan',
          type: 'link',
        },
        ...(isAdmin
          ? [{ href: '/dashboard', label: 'Quay lại không gian làm việc', type: 'link' as const }]
          : [{ href: '/flight-plans', label: 'Xem kế hoạch bay', type: 'link' as const }]),
      ]}
      code="403"
      compact={compact}
      description="Tài khoản của bạn không có quyền mở khu vực này. Nội dung được bảo vệ chưa được hiển thị."
      fallbackHref="/dashboard"
      title="Không có quyền truy cập"
    >
      {state.status === 'authenticated' ? (
        <p className="mt-3 flex flex-wrap items-center justify-center gap-1 text-xs text-muted-foreground">
          <span>Vai trò đang đăng nhập: </span>
          <StatusBadge presentation={getRolePresentation(state.user.role)} />
        </p>
      ) : null}
    </PageErrorState>
  );
}

export function NotFoundState({
  compact = false,
  context = 'PUBLIC',
  resourceName,
}: Readonly<{
  compact?: boolean;
  context?: ErrorPageContext;
  resourceName?: string;
}>) {
  const { state } = useAuth();
  const authenticated = state.status === 'authenticated';
  const admin = context === 'ADMIN' && authenticated && state.user.role === 'ADMIN';
  const actions =
    context === 'ADMIN' && admin
      ? [
          { href: '/admin', label: 'Đến trang quản trị', type: 'link' as const },
          { href: '/dashboard', label: 'Quay lại không gian làm việc', type: 'link' as const },
        ]
      : authenticated
        ? [
            { href: '/dashboard', label: 'Đến trang tổng quan', type: 'link' as const },
            { href: '/flight-plans', label: 'Xem kế hoạch bay', type: 'link' as const },
          ]
        : [
            { href: '/', label: 'Về trang chủ', type: 'link' as const },
            { href: '/login', label: 'Đăng nhập', type: 'link' as const },
          ];

  return (
    <PageErrorState
      actions={actions}
      code="404"
      compact={compact}
      description={
        resourceName
          ? `Không tìm thấy ${resourceName}. Mục này có thể đã được di chuyển hoặc tài khoản của bạn không có quyền truy cập.`
          : 'Không tìm thấy trang bạn yêu cầu. Trang có thể đã được chuyển hoặc không còn tồn tại.'
      }
      fallbackHref={authenticated ? '/dashboard' : '/'}
      title={resourceName ? `Không tìm thấy ${resourceName}` : 'Không tìm thấy trang'}
    />
  );
}

export function GenericErrorState({
  compact = false,
  onRetry,
  referenceId,
}: Readonly<{ compact?: boolean; onRetry(): void; referenceId?: string | null }>) {
  const { state } = useAuth();
  const authenticated = state.status === 'authenticated';
  return (
    <PageErrorState
      actions={[
        { label: 'Thử lại', onClick: onRetry, type: 'button' },
        {
          href: authenticated ? '/dashboard' : '/',
          label: authenticated ? 'Đến trang tổng quan' : 'Về trang chủ',
          type: 'link',
        },
      ]}
      code="500"
      compact={compact}
      description="SkyRoute không thể hoàn tất trang này. Vui lòng thử lại hoặc quay về trang quen thuộc."
      fallbackHref={authenticated ? '/dashboard' : '/'}
      referenceId={referenceId}
      title="Đã xảy ra lỗi"
    />
  );
}

export function QueryErrorState({
  context = 'WORKSPACE',
  error,
  onRetry,
  resourceName,
}: Readonly<{
  context?: ErrorPageContext;
  error: unknown;
  onRetry(): void;
  resourceName: string;
}>) {
  const normalized = normalizeUiError(error);
  if (normalized.category === 'FORBIDDEN') return <ForbiddenState compact />;
  if (normalized.category === 'NOT_FOUND') {
    return <NotFoundState compact context={context} resourceName={resourceName} />;
  }
  return <GenericErrorState compact onRetry={onRetry} referenceId={normalized.referenceId} />;
}
