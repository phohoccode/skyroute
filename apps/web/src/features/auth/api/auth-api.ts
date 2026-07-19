import { requestJson } from './api-client';
import type { ChangePasswordInput, RegisterInput, SuccessfulActionResponse } from '../types';

export function registerAccount(input: RegisterInput): Promise<void> {
  return requestJson('/auth/register', {
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    },
  }).then(() => undefined);
}

export function changePassword(
  request: <T>(path: string, init?: RequestInit) => Promise<T>,
  input: ChangePasswordInput,
): Promise<SuccessfulActionResponse> {
  return request<SuccessfulActionResponse>('/auth/change-password', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
}
