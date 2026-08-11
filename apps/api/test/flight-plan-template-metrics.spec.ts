import { describe, expect, it, vi } from 'vitest';
import type { EntityManager } from 'typeorm';

import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { SavedFlightPlanTemplate } from '@api/modules/flight-plan-templates/entities/saved-flight-plan-template.entity';
import {
  loadTemplateMetrics,
  templateMetricsFromRaw,
} from '@api/modules/flight-plan-templates/template-library-metrics';
import { templatePoiCountFromRaw } from '@api/modules/flight-plan-templates/template-poi-count';

describe('flight plan template metrics', () => {
  it('maps the canonical count fields and current-user flags from aggregate rows', () => {
    expect(
      templateMetricsFromRaw({
        saveCount: '3',
        savedByCurrentUser: '1',
        useCount: '5',
        usedByCurrentUser: '0',
      }),
    ).toEqual({
      saveCount: 3,
      savedByCurrentUser: true,
      useCount: 5,
      usedByCurrentUser: false,
    });
    expect(templateMetricsFromRaw(undefined)).toEqual({
      saveCount: 0,
      savedByCurrentUser: false,
      useCount: 0,
      usedByCurrentUser: false,
    });
  });

  it('counts persisted provenance including archived rows without a lifecycle filter', async () => {
    const countPlans = vi.fn().mockResolvedValueOnce(7).mockResolvedValueOnce(2);
    const countSaves = vi.fn().mockResolvedValueOnce(4).mockResolvedValueOnce(1);
    const manager = {
      getRepository: vi.fn((entity: unknown) => {
        if (entity === FlightPlan) return { countBy: countPlans };
        if (entity === SavedFlightPlanTemplate) return { countBy: countSaves };
        throw new Error('Unexpected repository');
      }),
    } as unknown as EntityManager;

    await expect(loadTemplateMetrics(manager, 'template-1', 'user-2')).resolves.toEqual({
      saveCount: 4,
      savedByCurrentUser: true,
      useCount: 7,
      usedByCurrentUser: true,
    });
    expect(countPlans).toHaveBeenNthCalledWith(1, { sourceTemplateId: 'template-1' });
    expect(countPlans).toHaveBeenNthCalledWith(2, {
      ownerId: 'user-2',
      sourceTemplateId: 'template-1',
    });
    expect(countSaves).toHaveBeenNthCalledWith(1, { templateId: 'template-1' });
    expect(countSaves).toHaveBeenNthCalledWith(2, {
      templateId: 'template-1',
      userId: 'user-2',
    });
  });

  it('maps the bounded current-version POI aggregate without materialized counters', () => {
    expect(templatePoiCountFromRaw({ poiCount: '3' })).toBe(3);
    expect(templatePoiCountFromRaw(undefined)).toBe(0);
  });
});
