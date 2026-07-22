import type { DashboardRequest, DashboardResponse } from '../types';

export const dashboardQueryKeys = {
  all: ['dashboard'] as const,
  overview: () => ['dashboard', 'overview'] as const,
};

export function getDashboard(request: DashboardRequest): Promise<DashboardResponse> {
  return request<DashboardResponse>('/dashboard');
}
