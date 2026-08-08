import { describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';

import { FlightPlanTemplateStatus } from '@api/modules/flight-plan-templates/entities/flight-plan-template.enums';
import { FlightPlanTemplate } from '@api/modules/flight-plan-templates/entities/flight-plan-template.entity';
import { FlightPlanTemplateVersion } from '@api/modules/flight-plan-templates/entities/flight-plan-template-version.entity';
import { FlightPlanTemplatesService } from '@api/modules/flight-plan-templates/flight-plan-templates.service';
import { FlightPlanTemplateNotFoundException } from '@api/modules/flight-plan-templates/flight-plan-template.exceptions';
import { User } from '@api/modules/users/entities/user.entity';
import { UserRole } from '@api/modules/users/entities/user.enums';

const principal = { role: UserRole.USER, sessionId: 'session-1', userId: 'user-2' } as const;

function publishedTemplate() {
  return {
    id: 'template-1',
    ownerId: 'owner-1',
    sourceFlightPlanId: 'plan-1',
    name: 'Template',
    description: null,
    status: FlightPlanTemplateStatus.PUBLISHED,
    currentVersionId: 'version-1',
    publishedAt: new Date('2026-08-01T00:00:00.000Z'),
    archivedAt: null,
    deletedAt: null,
    createdAt: new Date('2026-08-01T00:00:00.000Z'),
    updatedAt: new Date('2026-08-01T00:00:00.000Z'),
    owner: { id: 'owner-1', displayName: 'Nguyễn Quốc Việt' } as User,
  } as FlightPlanTemplate;
}

function useTestDependencies(template: FlightPlanTemplate | null) {
  const query = {
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    leftJoinAndSelect: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    setLock: vi.fn().mockReturnThis(),
    getOne: vi.fn().mockResolvedValue(template),
  };
  const version = {
    id: 'version-1',
    templateId: 'template-1',
    versionNumber: 1,
    reservePercent: '25.00',
    createdAt: new Date('2026-08-01T00:00:00.000Z'),
  } as FlightPlanTemplateVersion;
  const manager = {
    getRepository: (entity: unknown) =>
      entity === FlightPlanTemplate
        ? { createQueryBuilder: () => query, save: vi.fn((value) => Promise.resolve(value)) }
        : entity === FlightPlanTemplateVersion
          ? { findOneBy: vi.fn().mockResolvedValue(version) }
          : {},
    query: vi.fn().mockResolvedValue([
      {
        id: 'snapshot-waypoint-1',
        order: 0,
        geometry_wkt: 'POINT(106 10)',
        altitude_meters: '30.000',
        speed_mps: '5.000',
        hover_seconds: '0.00',
        type: 'HOME',
      },
      {
        id: 'snapshot-waypoint-2',
        order: 1,
        geometry_wkt: 'POINT(106.1 10.1)',
        altitude_meters: '40.000',
        speed_mps: '6.000',
        hover_seconds: '10.00',
        type: 'WAYPOINT',
      },
    ]),
  } as unknown as EntityManager;
  const dataSource = {
    transaction: (work: (value: EntityManager) => unknown) => work(manager),
  } as DataSource;
  return { dataSource, manager, query };
}

describe('FlightPlanTemplatesService', () => {
  it('lets another user use only a published immutable version without runtime analysis data', async () => {
    const { dataSource, manager } = useTestDependencies(publishedTemplate());
    const flightPlans = { createFromTemplate: vi.fn().mockResolvedValue({ id: 'plan-2' }) };
    const service = new FlightPlanTemplatesService(dataSource, flightPlans as never);

    await service.use(principal, 'template-1', {
      name: 'Kế hoạch mới',
      userDroneId: 'drone-2',
      batteryId: 'battery-2',
      scheduledAt: '2030-01-01T10:00:00.000Z',
    });

    expect(flightPlans.createFromTemplate).toHaveBeenCalledWith(
      principal,
      'template-1',
      'version-1',
      expect.objectContaining({
        batteryId: 'battery-2',
        reservePercent: 25,
        userDroneId: 'drone-2',
      }),
      [
        expect.objectContaining({ order: 0, type: 'HOME' }),
        expect.objectContaining({ order: 1, type: 'WAYPOINT' }),
      ],
      manager,
    );
    const waypoints = flightPlans.createFromTemplate.mock.calls[0]?.[4] as readonly object[];
    expect(waypoints.every((waypoint) => !('id' in waypoint))).toBe(true);
  });

  it('masks private cross-owner templates as not found', async () => {
    const { dataSource, query } = useTestDependencies(null);
    const service = new FlightPlanTemplatesService(dataSource, {} as never);

    await expect(service.getById(principal, '99')).rejects.toBeInstanceOf(
      FlightPlanTemplateNotFoundException,
    );
    expect(query.andWhere).toHaveBeenCalledWith(
      '(template.owner_id = :userId OR template.status = :published)',
      { published: FlightPlanTemplateStatus.PUBLISHED, userId: 'user-2' },
    );
    expect(query.andWhere).toHaveBeenCalledWith('template.deleted_at IS NULL');
  });

  it('returns the joined owner display name on public detail without private user fields', async () => {
    const { dataSource, query } = useTestDependencies(publishedTemplate());
    const service = new FlightPlanTemplatesService(dataSource, {} as never);

    const result = await service.getById(principal, 'template-1');

    expect(result.author).toEqual({ displayName: 'Nguyễn Quốc Việt' });
    expect(query.leftJoinAndSelect).toHaveBeenCalledWith('template.owner', 'owner');
    expect(query.select).toHaveBeenCalledWith(['template', 'owner.id', 'owner.displayName']);
    expect(JSON.stringify(result)).not.toMatch(/email|password|session|ownerId/i);
  });

  it('publishes an owner draft while preserving the immutable current version', async () => {
    const draft = publishedTemplate();
    draft.ownerId = principal.userId;
    draft.status = FlightPlanTemplateStatus.DRAFT;
    draft.publishedAt = null;
    const { dataSource } = useTestDependencies(draft);
    const service = new FlightPlanTemplatesService(dataSource, {} as never);

    const result = await service.publish(principal, draft.id);

    expect(result).toMatchObject({
      author: { displayName: 'Nguyễn Quốc Việt' },
      id: draft.id,
      isOwner: true,
      status: FlightPlanTemplateStatus.PUBLISHED,
      versionId: 'version-1',
      versionNumber: 1,
    });
    expect(result.publishedAt).toBeInstanceOf(Date);
    expect(result).not.toHaveProperty('sourceFlightPlanId');
    expect(result).not.toHaveProperty('ownerId');
  });

  it('maps each public list item to its joined owner without per-item user queries', async () => {
    const ownerA = { id: 'owner-1', displayName: 'Nguyễn Quốc Việt' } as User;
    const ownerB = { id: 'owner-2', displayName: 'Trần Minh Anh' } as User;
    const templateA = publishedTemplate();
    templateA.owner = ownerA;
    const templateB = {
      ...publishedTemplate(),
      id: 'template-2',
      ownerId: ownerB.id,
      currentVersionId: 'version-2',
      owner: ownerB,
    } as FlightPlanTemplate;
    const query = {
      addOrderBy: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      clone: vi.fn(),
      getMany: vi.fn().mockResolvedValue([templateA, templateB]),
      leftJoinAndSelect: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      take: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
    };
    query.clone.mockReturnValue({ getCount: vi.fn().mockResolvedValue(2) });
    const templateRepository = { createQueryBuilder: vi.fn().mockReturnValue(query) };
    const versionRepository = {
      findBy: vi.fn().mockResolvedValue([
        {
          id: 'version-1',
          templateId: 'template-1',
          versionNumber: 1,
          reservePercent: '20.00',
        },
        {
          id: 'version-2',
          templateId: 'template-2',
          versionNumber: 1,
          reservePercent: '20.00',
        },
      ]),
    };
    const countQuery = {
      addSelect: vi.fn().mockReturnThis(),
      from: vi.fn().mockReturnThis(),
      getRawMany: vi.fn().mockResolvedValue([
        { versionId: 'version-1', waypointCount: '2' },
        { versionId: 'version-2', waypointCount: '3' },
      ]),
      groupBy: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
    };
    const getRepository = vi.fn((entity: unknown) =>
      entity === FlightPlanTemplate ? templateRepository : versionRepository,
    );
    const dataSource = {
      createQueryBuilder: vi.fn().mockReturnValue(countQuery),
      getRepository,
    } as unknown as DataSource;
    const service = new FlightPlanTemplatesService(dataSource, {} as never);

    const result = await service.list(principal, { page: 1, pageSize: 20 });

    expect(result.items).toEqual([
      expect.objectContaining({
        author: { displayName: 'Nguyễn Quốc Việt' },
        id: 'template-1',
      }),
      expect.objectContaining({ author: { displayName: 'Trần Minh Anh' }, id: 'template-2' }),
    ]);
    expect(query.leftJoinAndSelect).toHaveBeenCalledWith('template.owner', 'owner');
    expect(query.select).toHaveBeenCalledWith(['template', 'owner.id', 'owner.displayName']);
    expect(getRepository).not.toHaveBeenCalledWith(User);
  });
});
