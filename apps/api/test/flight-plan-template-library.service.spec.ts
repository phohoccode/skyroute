import { describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';

import { SavedFlightPlanTemplate } from '@api/modules/flight-plan-templates/entities/saved-flight-plan-template.entity';
import { FlightPlanTemplateStatus } from '@api/modules/flight-plan-templates/entities/flight-plan-template.enums';
import { FlightPlanTemplate } from '@api/modules/flight-plan-templates/entities/flight-plan-template.entity';
import { FlightPlanTemplateVersion } from '@api/modules/flight-plan-templates/entities/flight-plan-template-version.entity';
import { FlightPlanTemplateLibraryService } from '@api/modules/flight-plan-templates/flight-plan-template-library.service';
import { FlightPlanTemplateSaveNotAllowedException } from '@api/modules/flight-plan-templates/flight-plan-template.exceptions';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { UserRole } from '@api/modules/users/entities/user.enums';

const principal = { role: UserRole.USER, sessionId: 'session-1', userId: 'user-2' } as const;

function queryBuilder(overrides: Readonly<Record<string, unknown>> = {}) {
  return {
    addOrderBy: vi.fn().mockReturnThis(),
    addSelect: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    clone: vi.fn().mockReturnThis(),
    getCount: vi.fn().mockResolvedValue(0),
    getMany: vi.fn().mockResolvedValue([]),
    getOne: vi.fn().mockResolvedValue(null),
    getRawAndEntities: vi.fn().mockResolvedValue({ entities: [], raw: [] }),
    getRawMany: vi.fn().mockResolvedValue([]),
    getRawOne: vi.fn().mockResolvedValue({ total: 0 }),
    groupBy: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    innerJoinAndSelect: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(),
    leftJoinAndSelect: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    setLock: vi.fn().mockReturnThis(),
    setParameter: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    ...overrides,
  };
}

describe('FlightPlanTemplateLibraryService', () => {
  it('saves a published template from another owner idempotently', async () => {
    const query = queryBuilder({
      getOne: vi.fn().mockResolvedValue({
        id: 'template-1',
        ownerId: 'owner-1',
        status: FlightPlanTemplateStatus.PUBLISHED,
      }),
    });
    const executeQuery = vi.fn().mockResolvedValue(undefined);
    const manager = {
      getRepository: vi.fn().mockReturnValue({ createQueryBuilder: () => query }),
      query: executeQuery,
    } as unknown as EntityManager;
    const dataSource = {
      transaction: (work: (value: EntityManager) => unknown) => work(manager),
    } as DataSource;

    const result = await new FlightPlanTemplateLibraryService(dataSource).save(
      principal,
      'template-1',
    );

    expect(result).toEqual({ saved: true });
    expect(executeQuery).toHaveBeenCalledWith(expect.stringContaining('ON DUPLICATE KEY UPDATE'), [
      principal.userId,
      'template-1',
    ]);
    expect(query.setLock).toHaveBeenCalledWith('pessimistic_write');
  });

  it.each([
    { ownerId: principal.userId, status: FlightPlanTemplateStatus.PUBLISHED },
    { ownerId: 'owner-1', status: FlightPlanTemplateStatus.DRAFT },
  ])('rejects saving an owner or unavailable template (%s)', async (template) => {
    const query = queryBuilder({
      getOne: vi.fn().mockResolvedValue({ id: 'template-1', ...template }),
    });
    const executeQuery = vi.fn();
    const manager = {
      getRepository: vi.fn().mockReturnValue({ createQueryBuilder: () => query }),
      query: executeQuery,
    } as unknown as EntityManager;
    const dataSource = {
      transaction: (work: (value: EntityManager) => unknown) => work(manager),
    } as DataSource;

    await expect(
      new FlightPlanTemplateLibraryService(dataSource).save(principal, 'template-1'),
    ).rejects.toBeInstanceOf(FlightPlanTemplateSaveNotAllowedException);
    expect(executeQuery).not.toHaveBeenCalled();
  });

  it('unsaves idempotently even when the template is no longer public', async () => {
    const deleteSave = vi.fn().mockResolvedValue({ affected: 0 });
    const dataSource = {
      getRepository: (entity: unknown) => {
        expect(entity).toBe(SavedFlightPlanTemplate);
        return { delete: deleteSave };
      },
    } as unknown as DataSource;

    await expect(
      new FlightPlanTemplateLibraryService(dataSource).unsave(principal, 'template-1'),
    ).resolves.toEqual({ saved: false });
    expect(deleteSave).toHaveBeenCalledWith({ templateId: 'template-1', userId: principal.userId });
  });

  it('orders saved templates by the projected save timestamp alias', async () => {
    const query = queryBuilder();
    const dataSource = {
      getRepository: (entity: unknown) => {
        expect(entity).toBe(FlightPlanTemplate);
        return { createQueryBuilder: () => query };
      },
    } as unknown as DataSource;

    await new FlightPlanTemplateLibraryService(dataSource).listSaved(principal, {
      page: 1,
      pageSize: 20,
    });

    expect(query.addSelect).toHaveBeenCalledWith('saved.created_at', 'savedAt');
    expect(query.orderBy).toHaveBeenCalledWith('savedAt', 'DESC');
  });

  it('keeps unavailable used-template history private while returning the owner plan provenance', async () => {
    const aggregate = queryBuilder({
      getRawMany: vi.fn().mockResolvedValue([
        {
          lastUsedAt: new Date('2026-08-09T00:00:00.000Z'),
          templateId: 'template-private',
          timesUsedByCurrentUser: '2',
        },
      ]),
    });
    const total = queryBuilder({ getRawOne: vi.fn().mockResolvedValue({ total: '1' }) });
    const latest = queryBuilder({
      getMany: vi.fn().mockResolvedValue([
        {
          archivedAt: null,
          id: 'plan-9',
          name: 'Kế hoạch của tôi',
          sourceTemplateId: 'template-private',
          sourceTemplateVersionId: 'version-1',
        } as FlightPlan,
      ]),
    });
    const templates = queryBuilder({
      getRawAndEntities: vi.fn().mockResolvedValue({ entities: [], raw: [] }),
    });
    const flightPlanBuilders = [aggregate, total, latest];
    const dataSource = {
      getRepository: vi.fn((entity: unknown) => {
        if (entity === FlightPlan) {
          return { createQueryBuilder: () => flightPlanBuilders.shift() };
        }
        if (entity === FlightPlanTemplate) return { createQueryBuilder: () => templates };
        if (entity === FlightPlanTemplateVersion) {
          return { findBy: vi.fn().mockResolvedValue([{ id: 'version-1', versionNumber: 1 }]) };
        }
        throw new Error('Unexpected repository');
      }),
    } as unknown as DataSource;

    const result = await new FlightPlanTemplateLibraryService(dataSource).listUsed(principal, {
      page: 1,
      pageSize: 20,
    });

    expect(result.items).toEqual([
      expect.objectContaining({
        currentAvailability: 'UNAVAILABLE',
        lastUsedVersionNumber: 1,
        relatedFlightPlan: { archived: false, id: 'plan-9', name: 'Kế hoạch của tôi' },
        template: null,
        templateId: 'template-private',
        timesUsedByCurrentUser: 2,
      }),
    ]);
    expect(JSON.stringify(result)).not.toContain('owner-1');
  });
});
