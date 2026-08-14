import { describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';

import {
  FlightPlanTemplateCategory,
  FlightPlanTemplateDiscoverySort,
  FlightPlanTemplateStatus,
} from '@api/modules/flight-plan-templates/entities/flight-plan-template.enums';
import { FlightPlanTemplate } from '@api/modules/flight-plan-templates/entities/flight-plan-template.entity';
import { FlightPlanTemplateVersion } from '@api/modules/flight-plan-templates/entities/flight-plan-template-version.entity';
import { SavedFlightPlanTemplate } from '@api/modules/flight-plan-templates/entities/saved-flight-plan-template.entity';
import { FlightPlanTemplateRating } from '@api/modules/flight-plan-templates/entities/flight-plan-template-rating.entity';
import { FlightPlanTemplatesService } from '@api/modules/flight-plan-templates/flight-plan-templates.service';
import { FlightPlanTemplateNotFoundException } from '@api/modules/flight-plan-templates/flight-plan-template.exceptions';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { User } from '@api/modules/users/entities/user.entity';
import { UserRole } from '@api/modules/users/entities/user.enums';

const principal = { role: UserRole.USER, sessionId: 'session-1', userId: 'user-2' } as const;

function publishedTemplate() {
  const currentVersion = {
    id: 'version-1',
    templateId: 'template-1',
    versionNumber: 1,
    reservePercent: '25.00',
    routeDistanceMeters: '1200.000',
    routeDurationSeconds: '300.000',
    waypointCount: 2,
    centroidLatitude: '10.0500000',
    centroidLongitude: '106.0500000',
    routeBounds: { east: 106.1, north: 10.1, south: 10, west: 106 },
    createdAt: new Date('2026-08-01T00:00:00.000Z'),
  } as FlightPlanTemplateVersion;
  return {
    id: 'template-1',
    ownerId: 'owner-1',
    sourceFlightPlanId: 'plan-1',
    name: 'Template',
    description: null,
    category: FlightPlanTemplateCategory.SCENIC,
    locationLabel: 'Ho Chi Minh City, Vietnam',
    locality: 'Ho Chi Minh City',
    region: 'Southern Vietnam',
    status: FlightPlanTemplateStatus.PUBLISHED,
    currentVersionId: 'version-1',
    currentVersion,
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
    routeDistanceMeters: '1200.000',
    routeDurationSeconds: '300.000',
    waypointCount: 2,
    centroidLatitude: '10.0500000',
    centroidLongitude: '106.0500000',
    routeBounds: { east: 106.1, north: 10.1, south: 10, west: 106 },
    createdAt: new Date('2026-08-01T00:00:00.000Z'),
  } as FlightPlanTemplateVersion;
  const confirmedFlightQuery = {
    andWhere: vi.fn().mockReturnThis(),
    getRawOne: vi.fn().mockResolvedValue({ confirmedFlightCount: '0' }),
    innerJoin: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
  };
  const ratingQuery = {
    addSelect: vi.fn().mockReturnThis(),
    getRawOne: vi.fn().mockResolvedValue({ averageRating: null, ratingCount: '0' }),
    select: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
  };
  const manager = {
    getRepository: (entity: unknown) =>
      entity === FlightPlanTemplate
        ? { createQueryBuilder: () => query, save: vi.fn((value) => Promise.resolve(value)) }
        : entity === FlightPlanTemplateVersion
          ? { findOneBy: vi.fn().mockResolvedValue(version) }
          : entity === FlightPlan
            ? {
                countBy: vi.fn().mockResolvedValue(0),
                createQueryBuilder: () => confirmedFlightQuery,
              }
            : entity === SavedFlightPlanTemplate
              ? { countBy: vi.fn().mockResolvedValue(0) }
              : entity === FlightPlanTemplateRating
                ? { createQueryBuilder: () => ratingQuery }
                : {},
    query: vi.fn().mockResolvedValue([
      {
        id: 'snapshot-waypoint-1',
        order: 0,
        geometry_wkt: 'POINT(106 10)',
        poi_description: null,
        poi_title: null,
        poi_type: null,
        altitude_meters: '30.000',
        speed_mps: '5.000',
        hover_seconds: '0.00',
        type: 'HOME',
      },
      {
        id: 'snapshot-waypoint-2',
        order: 1,
        geometry_wkt: 'POINT(106.1 10.1)',
        poi_description: null,
        poi_title: null,
        poi_type: null,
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
  const geocoding = {
    reverse: vi.fn().mockResolvedValue({ attributions: [], items: [] }),
  };
  return { dataSource, geocoding, manager, query };
}

describe('FlightPlanTemplatesService', () => {
  it('lets another user use only a published immutable version without runtime analysis data', async () => {
    const { dataSource, geocoding, manager } = useTestDependencies(publishedTemplate());
    const flightPlans = { createFromTemplate: vi.fn().mockResolvedValue({ id: 'plan-2' }) };
    const service = new FlightPlanTemplatesService(
      dataSource,
      flightPlans as never,
      geocoding as never,
    );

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
    const { dataSource, geocoding, query } = useTestDependencies(null);
    const service = new FlightPlanTemplatesService(dataSource, {} as never, geocoding as never);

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
    const { dataSource, geocoding, query } = useTestDependencies(publishedTemplate());
    const service = new FlightPlanTemplatesService(dataSource, {} as never, geocoding as never);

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
    const { dataSource, geocoding } = useTestDependencies(draft);
    const service = new FlightPlanTemplatesService(dataSource, {} as never, geocoding as never);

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

  it('publishes without location when reverse geocoding is unavailable', async () => {
    const draft = publishedTemplate();
    draft.ownerId = principal.userId;
    draft.status = FlightPlanTemplateStatus.DRAFT;
    draft.publishedAt = null;
    draft.locationLabel = null;
    draft.locality = null;
    draft.region = null;
    const { dataSource, geocoding } = useTestDependencies(draft);
    geocoding.reverse.mockRejectedValue(new Error('provider unavailable'));
    const service = new FlightPlanTemplatesService(dataSource, {} as never, geocoding as never);

    const result = await service.publish(principal, draft.id);

    expect(geocoding.reverse).toHaveBeenCalledWith({ latitude: 10.05, longitude: 106.05 });
    expect(result).toMatchObject({
      id: draft.id,
      location: null,
      status: FlightPlanTemplateStatus.PUBLISHED,
    });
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
      currentVersion: {
        ...publishedTemplate().currentVersion,
        id: 'version-2',
        templateId: 'template-2',
        waypointCount: 3,
      },
      owner: ownerB,
    } as FlightPlanTemplate;
    const query = {
      addSelect: vi.fn().mockReturnThis(),
      addOrderBy: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      clone: vi.fn(),
      getRawAndEntities: vi.fn().mockResolvedValue({
        entities: [templateA, templateB],
        raw: [
          {
            averageRating: '4.25',
            ratingCount: '4',
            saveCount: '3',
            savedByCurrentUser: '1',
            useCount: '4',
            usedByCurrentUser: '1',
          },
          {
            averageRating: null,
            ratingCount: '0',
            saveCount: '0',
            savedByCurrentUser: '0',
            useCount: '2',
            usedByCurrentUser: '0',
          },
        ],
      }),
      innerJoinAndSelect: vi.fn().mockReturnThis(),
      leftJoinAndSelect: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      setParameter: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      take: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
    };
    query.clone.mockReturnValue({ getCount: vi.fn().mockResolvedValue(2) });
    const templateRepository = { createQueryBuilder: vi.fn().mockReturnValue(query) };
    const getRepository = vi.fn(() => templateRepository);
    const dataSource = {
      getRepository,
    } as unknown as DataSource;
    const geocoding = { reverse: vi.fn() };
    const service = new FlightPlanTemplatesService(dataSource, {} as never, geocoding as never);

    const result = await service.list(principal, {
      page: 1,
      pageSize: 20,
      sort: FlightPlanTemplateDiscoverySort.NEWEST,
    });

    expect(result.items).toEqual([
      expect.objectContaining({
        author: { displayName: 'Nguyễn Quốc Việt' },
        averageRating: 4.25,
        id: 'template-1',
        ratingCount: 4,
        saveCount: 3,
        savedByCurrentUser: true,
        useCount: 4,
        usedByCurrentUser: true,
      }),
      expect.objectContaining({
        author: { displayName: 'Trần Minh Anh' },
        averageRating: null,
        id: 'template-2',
        ratingCount: 0,
        saveCount: 0,
        savedByCurrentUser: false,
        useCount: 2,
        usedByCurrentUser: false,
      }),
    ]);
    expect(query.leftJoinAndSelect).toHaveBeenCalledWith('template.owner', 'owner');
    expect(query.innerJoinAndSelect).toHaveBeenCalledWith('template.currentVersion', 'version');
    expect(query.select).toHaveBeenCalledWith([
      'template',
      'owner.id',
      'owner.displayName',
      'version',
    ]);
    expect(getRepository).not.toHaveBeenCalledWith(User);
  });

  it('applies bounded public discovery filters and deterministic most-used ordering', async () => {
    const query = {
      addOrderBy: vi.fn().mockReturnThis(),
      addSelect: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      clone: vi.fn(),
      getRawAndEntities: vi.fn().mockResolvedValue({ entities: [], raw: [] }),
      innerJoinAndSelect: vi.fn().mockReturnThis(),
      leftJoinAndSelect: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      setParameter: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      take: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
    };
    query.clone.mockReturnValue({ getCount: vi.fn().mockResolvedValue(0) });
    const dataSource = {
      getRepository: vi.fn().mockReturnValue({ createQueryBuilder: () => query }),
    } as unknown as DataSource;
    const service = new FlightPlanTemplatesService(
      dataSource,
      {} as never,
      { reverse: vi.fn() } as never,
    );

    await service.list(principal, {
      category: FlightPlanTemplateCategory.MOUNTAIN,
      maxDistanceMeters: 10_000,
      maxDurationSeconds: 3_600,
      minDistanceMeters: 1_000,
      minDurationSeconds: 300,
      page: 2,
      pageSize: 10,
      q: 'Da Lat',
      sort: FlightPlanTemplateDiscoverySort.MOST_USED,
    });

    expect(query.andWhere).toHaveBeenCalledWith(expect.stringContaining('LOCATE(:query'), {
      query: 'Da Lat',
    });
    expect(query.andWhere).toHaveBeenCalledWith('template.status = :status', {
      status: FlightPlanTemplateStatus.PUBLISHED,
    });
    expect(query.andWhere).toHaveBeenCalledWith('template.category = :category', {
      category: FlightPlanTemplateCategory.MOUNTAIN,
    });
    expect(query.andWhere).toHaveBeenCalledWith(
      'version.route_distance_meters >= :minDistanceMeters',
      { minDistanceMeters: 1_000 },
    );
    expect(query.andWhere).toHaveBeenCalledWith(
      'version.route_distance_meters <= :maxDistanceMeters',
      { maxDistanceMeters: 10_000 },
    );
    expect(query.andWhere).toHaveBeenCalledWith(
      'version.route_duration_seconds >= :minDurationSeconds',
      { minDurationSeconds: 300 },
    );
    expect(query.andWhere).toHaveBeenCalledWith(
      'version.route_duration_seconds <= :maxDurationSeconds',
      { maxDurationSeconds: 3_600 },
    );
    expect(query.orderBy).toHaveBeenCalledWith('useCount', 'DESC');
    expect(query.addOrderBy).toHaveBeenCalledWith('template.published_at', 'DESC');
    expect(query.addOrderBy).toHaveBeenCalledWith('template.id', 'DESC');
    expect(query.skip).toHaveBeenCalledWith(10);
    expect(query.take).toHaveBeenCalledWith(10);
  });
});
