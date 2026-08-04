import type { RequestWithSession } from '@web/features/auth/api/api-client';

import type { DashboardResponse } from '../types';

export const dashboardQueryKeys = {
  all: ['dashboard'] as const,
  overview: () => ['dashboard', 'overview'] as const,
};

export function getDashboard(request: RequestWithSession): Promise<DashboardResponse> {
  return request<DashboardResponse>('/dashboard');
}
