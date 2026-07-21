import { ApiClientError } from '@web/features/auth/api/api-client';
import type { RequestWithSession } from '@web/features/drones/types';

export type AdminUserStatus = 'ACTIVE' | 'ARCHIVED' | 'LOCKED';
export type AdminUser = Readonly<{
  archivedAt: string | null;
  createdAt: string;
  displayName: string;
  email: string;
  id: string;
  role: 'ADMIN' | 'USER';
  status: AdminUserStatus;
  updatedAt: string;
}>;

export type AdminDroneModelStatus = 'ACTIVE' | 'ARCHIVED' | 'DRAFT';
export type AdminDroneModel = Readonly<{
  archivedAt: string | null;
  createdAt: string;
  cruiseSpeedMps: string;
  effectiveAt: string | null;
  id: string;
  manufacturer: string;
  maxSpeedMps: string;
  maxWindSpeedMps: string;
  modelName: string;
  nominalFlightMinutes: string;
  publishedAt: string | null;
  status: AdminDroneModelStatus;
  updatedAt: string;
  version: number;
  weightKg: string;
}>;

export type Page<T> = Readonly<{
  items: readonly T[];
  page: number;
  pageSize: number;
  total: number;
}>;

export type DroneModelInput = Readonly<{
  cruiseSpeedMps: number;
  manufacturer: string;
  maxSpeedMps: number;
  maxWindSpeedMps: number;
  modelName: string;
  nominalFlightMinutes: number;
  version: number;
  weightKg: number;
}>;

export const adminKeys = {
  all: ['admin'] as const,
  users: () => ['admin', 'users'] as const,
  userList: (query: string) => ['admin', 'users', 'list', query] as const,
  user: (id: string) => ['admin', 'users', 'detail', id] as const,
  models: () => ['admin', 'drone-models'] as const,
  modelList: (query: string) => ['admin', 'drone-models', 'list', query] as const,
  model: (id: string) => ['admin', 'drone-models', 'detail', id] as const,
};

const jsonHeaders = { 'content-type': 'application/json' };

export function listAdminUsers(request: RequestWithSession, query: string) {
  return request<Page<AdminUser>>(`/admin/users?${query}`);
}

export function getAdminUser(request: RequestWithSession, id: string) {
  return request<AdminUser>(`/admin/users/${id}`);
}

export function changeAdminUserStatus(
  request: RequestWithSession,
  user: AdminUser,
  action: 'archive' | 'lock' | 'unlock',
  reasonCode: 'OTHER' | 'POLICY' | 'REQUESTED' | 'SECURITY',
  note?: string,
) {
  return request<AdminUser>(`/admin/users/${user.id}/actions/${action}`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      expectedUpdatedAt: user.updatedAt,
      reasonCode,
      ...(note?.trim() ? { note: note.trim() } : {}),
    }),
  });
}

export function listAdminDroneModels(request: RequestWithSession, query: string) {
  return request<Page<AdminDroneModel>>(`/admin/drone-models?${query}`);
}

export function getAdminDroneModel(request: RequestWithSession, id: string) {
  return request<AdminDroneModel>(`/admin/drone-models/${id}`);
}

export function createAdminDroneModel(request: RequestWithSession, input: DroneModelInput) {
  return request<AdminDroneModel>('/admin/drone-models', {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify(input),
  });
}

export function updateAdminDroneModel(
  request: RequestWithSession,
  model: AdminDroneModel,
  input: Omit<DroneModelInput, 'manufacturer' | 'modelName' | 'version'>,
) {
  return request<AdminDroneModel>(`/admin/drone-models/${model.id}`, {
    method: 'PATCH',
    headers: jsonHeaders,
    body: JSON.stringify({ ...input, expectedUpdatedAt: model.updatedAt }),
  });
}

export function changeAdminDroneModel(
  request: RequestWithSession,
  model: AdminDroneModel,
  action: 'archive' | 'publish',
) {
  return request<AdminDroneModel>(`/admin/drone-models/${model.id}/actions/${action}`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ expectedUpdatedAt: model.updatedAt }),
  });
}

export function createAdminDroneModelVersion(
  request: RequestWithSession,
  model: AdminDroneModel,
  version: number,
) {
  return request<AdminDroneModel>(`/admin/drone-models/${model.id}/actions/create-version`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ expectedUpdatedAt: model.updatedAt, version }),
  });
}

const adminErrorMessages: Readonly<Record<string, string>> = {
  ADMIN_LAST_ACTIVE_ADMIN_REQUIRED: 'At least one active administrator must remain.',
  ADMIN_USER_SELF_STATUS_CHANGE_FORBIDDEN: 'You cannot lock or archive your own account.',
  ADMIN_USER_VERSION_CONFLICT: 'This user changed since the page loaded. Refresh and try again.',
  ADMIN_AUDIT_WRITE_FAILED:
    'The change was not saved because its audit record could not be written.',
  DRONE_MODEL_VERSION_ALREADY_EXISTS: 'That model version already exists.',
  DRONE_MODEL_VERSION_CONFLICT: 'This model changed since the page loaded. Refresh and try again.',
  DRONE_MODEL_DRAFT_REQUIRED: 'Only draft versions can be edited.',
  DRONE_MODEL_ALREADY_ARCHIVED: 'This model version is already archived.',
};

export function getAdminErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    return (
      adminErrorMessages[error.options.code] ??
      (error.options.status >= 500
        ? 'SkyRoute could not complete this request. Try again.'
        : 'The requested change could not be completed.')
    );
  }
  return 'Unable to reach SkyRoute. Check your connection and try again.';
}
