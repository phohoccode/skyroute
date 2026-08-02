import { describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';

import { AnalysisSnapshotService } from '@api/modules/analyses/analysis-snapshot.service';
import { AnalysisInputOutdatedException } from '@api/modules/analyses/analysis.exceptions';
import type { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { UserRole } from '@api/modules/users/entities/user.enums';

describe('analysis submission route version', () => {
  it('rejects a stale expected route version before building or persisting a snapshot', async () => {
    const manager = {} as EntityManager;
    const dataSource = {
      transaction: (work: (transactionManager: EntityManager) => unknown) => work(manager),
    } as DataSource;
    const service = new AnalysisSnapshotService(dataSource, {} as never, {} as never, {} as never);
    const internals = service as unknown as {
      buildSnapshot(): Promise<never>;
      loadOwnedActivePlan(): Promise<FlightPlan>;
    };
    vi.spyOn(internals, 'loadOwnedActivePlan').mockResolvedValue({
      id: 'plan-1',
      routeVersion: 8,
    } as FlightPlan);
    const buildSnapshot = vi.spyOn(internals, 'buildSnapshot');

    await expect(
      service.prepareSubmission(
        { role: UserRole.USER, sessionId: 'session-1', userId: 'user-1' },
        'plan-1',
        7,
      ),
    ).rejects.toBeInstanceOf(AnalysisInputOutdatedException);
    expect(buildSnapshot).not.toHaveBeenCalled();
  });
});
