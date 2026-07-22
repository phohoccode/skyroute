import { describe, expect, it, vi } from 'vitest';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { DashboardController } from '@api/modules/dashboard/dashboard.controller';
import type { DashboardResponse } from '@api/modules/dashboard/dashboard.contract';
import type { DashboardService } from '@api/modules/dashboard/dashboard.service';
import { UserRole } from '@api/modules/users/entities/user.enums';

describe('DashboardController', () => {
  it('derives ownership only from the authenticated principal', async () => {
    const principal: AuthenticatedPrincipal = {
      role: UserRole.USER,
      sessionId: 'session-1',
      userId: 'user-1',
    };
    const response = {
      currentUser: { displayName: 'Pilot', id: 'user-1', role: UserRole.USER },
    } as DashboardResponse;
    const get = vi.fn().mockResolvedValue(response);
    const controller = new DashboardController({ get } as unknown as DashboardService);

    await expect(controller.get(principal)).resolves.toBe(response);
    expect(get).toHaveBeenCalledWith(principal);
    expect(get).toHaveBeenCalledTimes(1);
  });
});
