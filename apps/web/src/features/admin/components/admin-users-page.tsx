'use client';

import { Archive, Eye, Lock, LockOpen, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  adminKeys,
  changeAdminUserStatus,
  getAdminErrorMessage,
  listAdminUsers,
  type AdminUser,
} from '@web/features/admin/api/admin-api';
import {
  buttonClass,
  cautionButtonClass,
  destructiveButtonClass,
  EmptyState,
  ErrorState,
  formatDate,
  inputClass,
  Pagination,
  StatusBadge,
} from '@web/features/admin/components/admin-ui';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { CollectionSkeleton } from '@web/components/shared/loading-skeletons';
import { useDebouncedSearchValue, useFirstPageOnDebouncedChange } from '@web/lib/search';
import { focusMainHeadingAfterDialogClose } from '@web/lib/focus';
import { StatusBadge as SemanticStatusBadge } from '@web/components/status/status-badge';
import { getRolePresentation } from '@web/components/status/access-status-presentations';

type UserAction = 'archive' | 'lock' | 'unlock';

export function AdminUsersPage() {
  const { request, state } = useAuth();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedSearchValue(searchInput);
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const queryPage = useFirstPageOnDebouncedChange(debouncedSearch, page, setPage);
  const [pending, setPending] = useState<{ action: UserAction; user: AdminUser } | null>(null);
  const [reasonCode, setReasonCode] = useState<'POLICY' | 'SECURITY' | 'REQUESTED' | 'OTHER'>(
    'POLICY',
  );
  const [note, setNote] = useState('');
  const query = new URLSearchParams({
    page: String(queryPage),
    pageSize: '25',
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
    ...(role ? { role } : {}),
    ...(status ? { status } : {}),
  }).toString();
  const users = useQuery({
    queryKey: adminKeys.userList(query),
    queryFn: ({ signal }) => listAdminUsers(request, query, signal),
    placeholderData: (previousData) => previousData,
  });
  const mutation = useMutation({
    mutationFn: ({ action, user }: { action: UserAction; user: AdminUser }) =>
      changeAdminUserStatus(request, user, action, reasonCode, note),
    onSuccess: async (user) => {
      setPending(null);
      setNote('');
      queryClient.setQueryData(adminKeys.user(user.id), user);
      await queryClient.invalidateQueries({ queryKey: adminKeys.users() });
      focusMainHeadingAfterDialogClose();
    },
  });

  if (state.status !== 'authenticated') return null;
  const userPage = users.data;
  const openAction = (user: AdminUser, action: UserAction) => {
    mutation.reset();
    setPending({ action, user });
  };

  return (
    <section>
      <div>
        <p className="text-sm font-medium text-muted-foreground">Danh tính và quyền truy cập</p>
        <h1 className="text-2xl font-semibold">Người dùng</h1>
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-[minmax(14rem,1fr)_12rem_12rem]">
        <label className="relative">
          <span className="sr-only">Tìm người dùng</span>
          <Search
            aria-hidden="true"
            className="absolute left-3 top-3 size-4 text-muted-foreground"
          />
          <input
            className={`${inputClass} pl-9`}
            onChange={(event) => {
              setSearchInput(event.target.value);
            }}
            placeholder="Tìm theo tên hoặc email"
            value={searchInput}
          />
        </label>
        <label>
          <span className="sr-only">Lọc theo vai trò</span>
          <select
            className={inputClass}
            onChange={(event) => {
              setRole(event.target.value);
              setPage(1);
            }}
            value={role}
          >
            <option value="">Tất cả vai trò</option>
            <option value="ADMIN">Quản trị viên</option>
            <option value="USER">Người dùng</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Lọc theo trạng thái</span>
          <select
            className={inputClass}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            value={status}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="ACTIVE">Đang hoạt động</option>
            <option value="LOCKED">Đã khóa</option>
            <option value="ARCHIVED">Đã lưu trữ</option>
          </select>
        </label>
      </div>
      <div className="mt-5">
        {users.isLoading ? (
          <CollectionSkeleton label="Đang tải người dùng" />
        ) : users.isError ? (
          <ErrorState
            message={getAdminErrorMessage(users.error)}
            retry={() => void users.refetch()}
          />
        ) : userPage === undefined ? (
          <CollectionSkeleton label="Đang tải người dùng" />
        ) : userPage.items.length === 0 ? (
          <EmptyState>Không có người dùng phù hợp bộ lọc.</EmptyState>
        ) : (
          <>
            <ul className="divide-y border-y md:hidden" data-testid="admin-users-mobile-list">
              {userPage.items.map((user) => {
                const self = user.id === state.user.id;
                return (
                  <li className="space-y-4 py-5" key={user.id}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium">{user.displayName}</p>
                        <p className="break-all text-sm text-muted-foreground">{user.email}</p>
                      </div>
                      <StatusBadge status={user.status} />
                    </div>
                    <dl className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <dt className="text-muted-foreground">Vai trò</dt>
                        <dd className="mt-1">
                          <SemanticStatusBadge presentation={getRolePresentation(user.role)} />
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Đã cập nhật</dt>
                        <dd>{formatDate(user.updatedAt)}</dd>
                      </div>
                    </dl>
                    <div className="flex flex-wrap gap-2">
                      <Link className={buttonClass} href={`/admin/users/${user.id}`}>
                        <Eye aria-hidden="true" className="size-4" /> Xem
                      </Link>
                      {user.status === 'ACTIVE' ? (
                        <button
                          className={cautionButtonClass}
                          disabled={self}
                          onClick={() => openAction(user, 'lock')}
                          title={self ? 'Bạn không thể khóa tài khoản của mình' : undefined}
                          type="button"
                        >
                          <Lock aria-hidden="true" className="size-4" />
                          Khóa
                        </button>
                      ) : user.status === 'LOCKED' ? (
                        <button
                          className={buttonClass}
                          onClick={() => openAction(user, 'unlock')}
                          type="button"
                        >
                          <LockOpen aria-hidden="true" className="size-4" />
                          Mở khóa
                        </button>
                      ) : null}
                      {user.status !== 'ARCHIVED' ? (
                        <button
                          className={cautionButtonClass}
                          disabled={self}
                          onClick={() => openAction(user, 'archive')}
                          title={self ? 'Bạn không thể lưu trữ tài khoản của mình' : undefined}
                          type="button"
                        >
                          <Archive aria-hidden="true" className="size-4" />
                          Lưu trữ
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto md:block" data-testid="admin-users-table">
              <table className="w-full min-w-[54rem] border-collapse text-left text-sm">
                <thead className="border-y bg-muted/50">
                  <tr>
                    <th className="p-3">Người dùng</th>
                    <th className="p-3">Vai trò</th>
                    <th className="p-3">Trạng thái</th>
                    <th className="p-3">Đã tạo</th>
                    <th className="p-3">Đã cập nhật</th>
                    <th className="p-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {userPage.items.map((user) => {
                    const self = user.id === state.user.id;
                    return (
                      <tr className="border-b" key={user.id}>
                        <td className="p-3">
                          <p className="font-medium">{user.displayName}</p>
                          <p className="text-muted-foreground">{user.email}</p>
                        </td>
                        <td className="p-3">
                          <SemanticStatusBadge presentation={getRolePresentation(user.role)} />
                        </td>
                        <td className="p-3">
                          <StatusBadge status={user.status} />
                        </td>
                        <td className="p-3">{formatDate(user.createdAt)}</td>
                        <td className="p-3">{formatDate(user.updatedAt)}</td>
                        <td className="p-3">
                          <div className="flex justify-end gap-2">
                            <Link
                              aria-label={`Xem ${user.displayName}`}
                              className={buttonClass}
                              href={`/admin/users/${user.id}`}
                            >
                              <Eye aria-hidden="true" className="size-4" />
                              Xem
                            </Link>
                            {user.status === 'ACTIVE' ? (
                              <button
                                className={destructiveButtonClass}
                                disabled={self}
                                title={self ? 'Bạn không thể khóa tài khoản của mình' : undefined}
                                onClick={() => openAction(user, 'lock')}
                              >
                                <Lock aria-hidden="true" className="size-4" />
                                Khóa
                              </button>
                            ) : user.status === 'LOCKED' ? (
                              <button
                                className={buttonClass}
                                onClick={() => openAction(user, 'unlock')}
                              >
                                <LockOpen aria-hidden="true" className="size-4" />
                                Mở khóa
                              </button>
                            ) : null}
                            {user.status !== 'ARCHIVED' ? (
                              <button
                                className={cautionButtonClass}
                                disabled={self}
                                title={
                                  self ? 'Bạn không thể lưu trữ tài khoản của mình' : undefined
                                }
                                onClick={() => openAction(user, 'archive')}
                              >
                                <Archive aria-hidden="true" className="size-4" />
                                Lưu trữ
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      {userPage ? (
        <Pagination
          page={queryPage}
          pageSize={userPage.pageSize}
          setPage={setPage}
          total={userPage.total}
        />
      ) : null}
      {pending ? (
        <ConfirmationDialog
          actionLabel={
            pending.action === 'lock'
              ? 'Khóa người dùng'
              : pending.action === 'unlock'
                ? 'Mở khóa người dùng'
                : 'Lưu trữ người dùng'
          }
          description={
            pending.action === 'unlock'
              ? 'Người dùng có thể đăng nhập lại, nhưng các phiên đã thu hồi vẫn không được khôi phục.'
              : 'Thao tác này thu hồi ngay các phiên đang hoạt động. Người dùng phải đăng nhập lại sau khi quản trị viên khôi phục quyền truy cập.'
          }
          intent={pending.action === 'unlock' ? 'default' : 'destructive'}
          onConfirm={() => mutation.mutate(pending)}
          onOpenChange={(open) => !open && setPending(null)}
          open
          pending={mutation.isPending}
          pendingLabel={
            pending.action === 'lock'
              ? 'Đang khóa...'
              : pending.action === 'unlock'
                ? 'Đang mở khóa...'
                : 'Đang lưu trữ...'
          }
          title={`${pending.action === 'lock' ? 'Khóa' : pending.action === 'unlock' ? 'Mở khóa' : 'Lưu trữ'} ${pending.user.displayName}?`}
        >
          <div className="grid gap-4">
            <label className="text-sm font-medium">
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
            <label className="text-sm font-medium">
              Ghi chú (không bắt buộc)
              <textarea
                className="mt-1 min-h-24 w-full rounded-md border bg-background p-3 text-sm"
                maxLength={500}
                onChange={(event) => setNote(event.target.value)}
                value={note}
              />
            </label>
            {mutation.isError ? (
              <p className="text-sm text-destructive" role="alert">
                {getAdminErrorMessage(mutation.error)}
              </p>
            ) : null}
          </div>
        </ConfirmationDialog>
      ) : null}
    </section>
  );
}
