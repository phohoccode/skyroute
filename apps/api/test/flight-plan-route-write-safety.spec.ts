import { describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';

import { FlightPlansService } from '@api/modules/flight-plans/flight-plans.service';
import type { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { UserRole } from '@api/modules/users/entities/user.enums';

describe('flight plan route write safety', () => {
  it('rejects an invalid coordinate before mutating the plan or replacing stored waypoints', async () => {
    const save = vi.fn();
    const manager = {
      getRepository: () => ({ save }),
    } as unknown as EntityManager;
    const dataSource = {
      transaction: (work: (transactionManager: EntityManager) => unknown) => work(manager),
    } as DataSource;
    const service = new FlightPlansService(
      dataSource,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const internals = service as unknown as {
      loadOwnedPlan(): Promise<FlightPlan>;
      waypointStore: { replace: ReturnType<typeof vi.fn> };
    };
    vi.spyOn(internals, 'loadOwnedPlan').mockResolvedValue({
      id: '1',
      routeVersion: 7,
    } as FlightPlan);
    const replace = vi.spyOn(internals.waypointStore, 'replace');

    await expect(
      service.replaceWaypoints(
        { role: UserRole.USER, sessionId: 'session-1', userId: 'user-1' },
        '1',
        {
          expectedRouteVersion: 7,
          waypoints: [
            {
              altitudeMeters: 10,
              hoverSeconds: 0,
              latitude: Number.NaN,
              longitude: 106,
              order: 0,
              speedMps: 5,
              type: 'HOME',
            },
          ],
        },
      ),
    ).rejects.toBeDefined();

    expect(save).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
});
