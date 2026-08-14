import { describe, expect, it, vi } from 'vitest';
import type { EntityManager } from 'typeorm';

import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { SavedFlightPlanTemplate } from '@api/modules/flight-plan-templates/entities/saved-flight-plan-template.entity';
import { FlightPlanTemplateRating } from '@api/modules/flight-plan-templates/entities/flight-plan-template-rating.entity';
import {
  addTemplateLibraryMetrics,
  loadConfirmedFlightCountsByVersion,
  loadTemplateMetrics,
  templateMetricsFromRaw,
} from '@api/modules/flight-plan-templates/template-library-metrics';
import { templatePoiCountFromRaw } from '@api/modules/flight-plan-templates/template-poi-count';

describe('flight plan template metrics', () => {
  it('adds rating AVG/COUNT as independent list subqueries without joining rating rows', () => {
    const addSelect = vi.fn().mockReturnThis();
    const query = {
      addSelect,
      setParameter: vi.fn().mockReturnThis(),
    };
    addTemplateLibraryMetrics(query as never, 'user-2');
    const aliases = (
      addSelect.mock.calls as unknown as readonly (readonly [unknown, string])[]
    ).map(([, alias]) => alias);
    expect(aliases).toContain('averageRating');
    expect(aliases).toContain('ratingCount');
    expect(aliases).toContain('reviewCount');
    expect(query).not.toHaveProperty('innerJoin');
    expect(query).not.toHaveProperty('leftJoin');
  });

  it('maps the canonical count fields and current-user flags from aggregate rows', () => {
    expect(
      templateMetricsFromRaw({
        confirmedFlightCount: '2',
        averageRating: '4.25',
        ratingCount: '4',
        reviewCount: '3',
        saveCount: '3',
        savedByCurrentUser: '1',
        useCount: '5',
        usedByCurrentUser: '0',
      }),
    ).toEqual({
      averageRating: 4.25,
      confirmedFlightCount: 2,
      saveCount: 3,
      ratingCount: 4,
      reviewCount: 3,
      savedByCurrentUser: true,
      useCount: 5,
      usedByCurrentUser: false,
    });
    expect(templateMetricsFromRaw(undefined)).toEqual({
      averageRating: null,
      confirmedFlightCount: 0,
      saveCount: 0,
      ratingCount: 0,
      reviewCount: 0,
      savedByCurrentUser: false,
      useCount: 0,
      usedByCurrentUser: false,
    });
  });

  it('counts persisted provenance including archived rows without a lifecycle filter', async () => {
    const countPlans = vi.fn().mockResolvedValueOnce(7).mockResolvedValueOnce(2);
    const countSaves = vi.fn().mockResolvedValueOnce(4).mockResolvedValueOnce(1);
    const confirmedQuery = {
      andWhere: vi.fn().mockReturnThis(),
      getRawOne: vi.fn().mockResolvedValue({ count: '3' }),
      innerJoin: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
    };
    const ratingQuery = {
      addSelect: vi.fn().mockReturnThis(),
      getRawOne: vi
        .fn()
        .mockResolvedValue({ averageRating: '4.5', ratingCount: '2', reviewCount: '1' }),
      select: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
    };
    const manager = {
      getRepository: vi.fn((entity: unknown) => {
        if (entity === FlightPlan)
          return { countBy: countPlans, createQueryBuilder: vi.fn(() => confirmedQuery) };
        if (entity === SavedFlightPlanTemplate) return { countBy: countSaves };
        if (entity === FlightPlanTemplateRating)
          return { createQueryBuilder: vi.fn(() => ratingQuery) };
        throw new Error('Unexpected repository');
      }),
    } as unknown as EntityManager;

    await expect(loadTemplateMetrics(manager, 'template-1', 'user-2')).resolves.toEqual({
      averageRating: 4.5,
      confirmedFlightCount: 3,
      saveCount: 4,
      ratingCount: 2,
      reviewCount: 1,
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
    expect(confirmedQuery.innerJoin).toHaveBeenCalledWith(
      expect.any(Function),
      'confirmedLog',
      expect.stringContaining('confirmedLog.archived_at IS NULL'),
      { confirmedFlightLogStatus: 'CONFIRMED' },
    );
    expect(confirmedQuery.select).toHaveBeenCalledWith('COUNT(DISTINCT confirmedPlan.id)', 'count');
    expect(confirmedQuery.andWhere).toHaveBeenCalledWith(
      'confirmedPlan.source_template_version_id IS NOT NULL',
    );
  });

  it('groups exact immutable version provenance without double-counting logs', async () => {
    const versionQuery = {
      addSelect: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      getRawMany: vi.fn().mockResolvedValue([
        { confirmedFlightCount: '2', versionId: 'version-1' },
        { confirmedFlightCount: '1', versionId: 'version-2' },
      ]),
      groupBy: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
    };
    const manager = {
      getRepository: vi.fn(() => ({ createQueryBuilder: vi.fn(() => versionQuery) })),
    } as unknown as EntityManager;

    await expect(
      loadConfirmedFlightCountsByVersion(manager, 'template-1', ['version-1', 'version-2']),
    ).resolves.toEqual(
      new Map([
        ['version-1', 2],
        ['version-2', 1],
      ]),
    );
    expect(versionQuery.addSelect).toHaveBeenCalledWith(
      'COUNT(DISTINCT confirmedPlan.id)',
      'confirmedFlightCount',
    );
    expect(versionQuery.groupBy).toHaveBeenCalledWith('confirmedPlan.source_template_version_id');
  });

  it('maps the bounded current-version POI aggregate without materialized counters', () => {
    expect(templatePoiCountFromRaw({ poiCount: '3' })).toBe(3);
    expect(templatePoiCountFromRaw(undefined)).toBe(0);
  });
});
