'use client';

import { Eye, Search } from 'lucide-react';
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
  AdminDialog,
  buttonClass,
  destructiveButtonClass,
  EmptyState,
  ErrorState,
  formatDate,
  inputClass,
  Pagination,
  primaryButtonClass,
  StatusBadge,
} from '@web/features/admin/components/admin-ui';
import { useAuth } from '@web/features/auth/hooks/use-auth';
import { CollectionSkeleton } from '@web/components/shared/loading-skeletons';
import { useDebouncedSearchValue, useFirstPageOnDebouncedChange } from '@web/lib/search';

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
        <p className="text-sm font-medium text-muted-foreground">Identity and access</p>
        <h1 className="text-2xl font-semibold">Users</h1>
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-[minmax(14rem,1fr)_12rem_12rem]">
        <label className="relative">
          <span className="sr-only">Search users</span>
          <Search
            aria-hidden="true"
            className="absolute left-3 top-3 size-4 text-muted-foreground"
          />
          <input
            className={`${inputClass} pl-9`}
            onChange={(event) => {
              setSearchInput(event.target.value);
            }}
            placeholder="Search name or email"
            value={searchInput}
          />
        </label>
        <label>
          <span className="sr-only">Filter by role</span>
          <select
            className={inputClass}
            onChange={(event) => {
              setRole(event.target.value);
              setPage(1);
            }}
            value={role}
          >
            <option value="">All roles</option>
            <option value="ADMIN">ADMIN</option>
            <option value="USER">USER</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Filter by status</span>
          <select
            className={inputClass}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            value={status}
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="LOCKED">LOCKED</option>
            <option value="ARCHIVED">ARCHIVED</option>
          </select>
        </label>
      </div>
      <div className="mt-5">
        {users.isLoading ? (
          <CollectionSkeleton label="Loading users" />
        ) : users.isError ? (
          <ErrorState
            message={getAdminErrorMessage(users.error)}
            retry={() => void users.refetch()}
          />
        ) : userPage === undefined ? (
          <CollectionSkeleton label="Loading users" />
        ) : userPage.items.length === 0 ? (
          <EmptyState>No users match these filters.</EmptyState>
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
                        <dt className="text-muted-foreground">Role</dt>
                        <dd>{user.role}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Updated</dt>
                        <dd>{formatDate(user.updatedAt)}</dd>
                      </div>
                    </dl>
                    <div className="flex flex-wrap gap-2">
                      <Link className={buttonClass} href={`/admin/users/${user.id}`}>
                        <Eye aria-hidden="true" className="size-4" /> View
                      </Link>
                      {user.status === 'ACTIVE' ? (
                        <button
                          className={buttonClass}
                          disabled={self}
                          onClick={() => openAction(user, 'lock')}
                          title={self ? 'You cannot lock your own account' : undefined}
                          type="button"
                        >
                          Lock
                        </button>
                      ) : user.status === 'LOCKED' ? (
                        <button
                          className={buttonClass}
                          onClick={() => openAction(user, 'unlock')}
                          type="button"
                        >
                          Unlock
                        </button>
                      ) : null}
                      {user.status !== 'ARCHIVED' ? (
                        <button
                          className={destructiveButtonClass}
                          disabled={self}
                          onClick={() => openAction(user, 'archive')}
                          title={self ? 'You cannot archive your own account' : undefined}
                          type="button"
                        >
                          Archive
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
                    <th className="p-3">User</th>
                    <th className="p-3">Role</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Created</th>
                    <th className="p-3">Updated</th>
                    <th className="p-3 text-right">Actions</th>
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
                        <td className="p-3">{user.role}</td>
                        <td className="p-3">
                          <StatusBadge status={user.status} />
                        </td>
                        <td className="p-3">{formatDate(user.createdAt)}</td>
                        <td className="p-3">{formatDate(user.updatedAt)}</td>
                        <td className="p-3">
                          <div className="flex justify-end gap-2">
                            <Link
                              aria-label={`View ${user.displayName}`}
                              className={buttonClass}
                              href={`/admin/users/${user.id}`}
                            >
                              <Eye aria-hidden="true" className="size-4" />
                              View
                            </Link>
                            {user.status === 'ACTIVE' ? (
                              <button
                                className={buttonClass}
                                disabled={self}
                                title={self ? 'You cannot lock your own account' : undefined}
                                onClick={() => openAction(user, 'lock')}
                              >
                                Lock
                              </button>
                            ) : user.status === 'LOCKED' ? (
                              <button
                                className={buttonClass}
                                onClick={() => openAction(user, 'unlock')}
                              >
                                Unlock
                              </button>
                            ) : null}
                            {user.status !== 'ARCHIVED' ? (
                              <button
                                className={destructiveButtonClass}
                                disabled={self}
                                title={self ? 'You cannot archive your own account' : undefined}
                                onClick={() => openAction(user, 'archive')}
                              >
                                Archive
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
        <AdminDialog
          close={() => {
            if (!mutation.isPending) setPending(null);
          }}
          title={`${pending.action[0].toUpperCase()}${pending.action.slice(1)} ${pending.user.displayName}?`}
        >
          <p className="text-sm text-muted-foreground">
            {pending.action === 'unlock'
              ? 'The user can sign in again, but revoked sessions remain revoked.'
              : 'This immediately revokes active sessions. The user must sign in again after an administrator restores access.'}
          </p>
          <div className="mt-4 grid gap-4">
            <label className="text-sm font-medium">
              Reason
              <select
                className={`${inputClass} mt-1`}
                onChange={(event) => setReasonCode(event.target.value as typeof reasonCode)}
                value={reasonCode}
              >
                <option value="POLICY">Policy</option>
                <option value="SECURITY">Security</option>
                <option value="REQUESTED">User requested</option>
                <option value="OTHER">Other</option>
              </select>
            </label>
            <label className="text-sm font-medium">
              Note (optional)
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
            <div className="flex justify-end gap-2">
              <button
                className={buttonClass}
                disabled={mutation.isPending}
                onClick={() => setPending(null)}
              >
                Cancel
              </button>
              <button
                className={
                  pending.action === 'archive' ? destructiveButtonClass : primaryButtonClass
                }
                disabled={mutation.isPending}
                onClick={() => mutation.mutate(pending)}
              >
                {mutation.isPending ? 'Saving...' : `Confirm ${pending.action}`}
              </button>
            </div>
          </div>
        </AdminDialog>
      ) : null}
    </section>
  );
}
