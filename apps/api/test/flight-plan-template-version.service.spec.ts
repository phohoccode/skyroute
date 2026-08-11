import { describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';

import {
  FlightPlanTemplatePoiType,
  FlightPlanTemplateStatus,
} from '@api/modules/flight-plan-templates/entities/flight-plan-template.enums';
import { FlightPlanTemplate } from '@api/modules/flight-plan-templates/entities/flight-plan-template.entity';
import type { FlightPlanTemplateVersion } from '@api/modules/flight-plan-templates/entities/flight-plan-template-version.entity';
import { FlightPlanTemplateVersionWaypoint } from '@api/modules/flight-plan-templates/entities/flight-plan-template-version-waypoint.entity';
import {
  FlightPlanTemplatePendingVersionExistsException,
  FlightPlanTemplateStateConflictException,
  FlightPlanTemplateVersionNotFoundException,
} from '@api/modules/flight-plan-templates/flight-plan-template.exceptions';
import { FlightPlanTemplateVersionService } from '@api/modules/flight-plan-templates/flight-plan-template-version.service';
import { UserRole } from '@api/modules/users/entities/user.enums';

const principal = { role: UserRole.USER, sessionId: 'session-1', userId: 'owner-1' } as const;

const waypointRows = [
  {
    altitude_meters: '30.000',
    geometry_wkt: 'POINT(106 10)',
    hover_seconds: '0.00',
    id: 'waypoint-1',
    order: 0,
    poi_description: null,
    poi_title: null,
    poi_type: null,
    speed_mps: '5.000',
    type: 'HOME',
  },
  {
    altitude_meters: '40.000',
    geometry_wkt: 'POINT(106.1 10.1)',
    hover_seconds: '5.00',
    id: 'waypoint-2',
    order: 1,
    poi_description: null,
    poi_title: null,
    poi_type: null,
    speed_mps: '6.000',
    type: 'WAYPOINT',
  },
] as const;

function setupVersionService() {
  const template = {
    currentVersionId: 'version-1',
    deletedAt: null,
    id: 'template-1',
    ownerId: principal.userId,
    pendingVersionId: null,
    status: FlightPlanTemplateStatus.PUBLISHED,
  } as FlightPlanTemplate;
  const pendingVersion = {
    centroidLatitude: '10.0500000',
    centroidLongitude: '106.0500000',
    createdAt: new Date('2026-08-10T00:00:00.000Z'),
    id: 'version-2',
    reservePercent: '20.00',
    routeBounds: { east: 106.1, north: 10.1, south: 10, west: 106 },
    routeDistanceMeters: '15605.157',
    routeDurationSeconds: '2600.860',
    sourceFlightPlanId: 'plan-2',
    templateId: template.id,
    versionNumber: 2,
    waypointCount: 2,
  } as FlightPlanTemplateVersion;
  const templateQuery = {
    andWhere: vi.fn().mockReturnThis(),
    getOne: vi.fn().mockImplementation(() => Promise.resolve(template)),
    setLock: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
  };
  const maximumQuery = {
    getRawOne: vi.fn().mockResolvedValue({ maximum: 1 }),
    select: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
  };
  const templateSave = vi.fn((value: FlightPlanTemplate) => Promise.resolve(value));
  const versionRemove = vi.fn().mockResolvedValue(undefined);
  const versionRepository = {
    create: vi.fn(() => pendingVersion),
    createQueryBuilder: () => maximumQuery,
    findOneBy: vi.fn().mockResolvedValue(pendingVersion),
    remove: versionRemove,
    save: vi.fn().mockResolvedValue(pendingVersion),
  };
  const storedWaypointRows: Array<
    Omit<(typeof waypointRows)[number], 'poi_description' | 'poi_title' | 'poi_type'> & {
      poi_description: string | null;
      poi_title: string | null;
      poi_type: FlightPlanTemplatePoiType | null;
    }
  > = waypointRows.map((row) => ({ ...row }));
  const waypointUpdate = vi.fn(
    (
      criteria: Readonly<{ id: string; versionId: string }>,
      value: Readonly<{
        poiDescription: string | null;
        poiTitle: string | null;
        poiType: FlightPlanTemplatePoiType | null;
      }>,
    ) => {
      const waypoint = storedWaypointRows.find((row) => row.id === criteria.id);
      if (criteria.versionId !== pendingVersion.id || waypoint === undefined) {
        return Promise.resolve({ affected: 0 });
      }
      waypoint.poi_description = value.poiDescription;
      waypoint.poi_title = value.poiTitle;
      waypoint.poi_type = value.poiType;
      return Promise.resolve({ affected: 1 });
    },
  );
  const waypointRepository = { update: waypointUpdate };
  const query = vi.fn((sql: string) =>
    Promise.resolve(sql.includes('SELECT `id`') ? storedWaypointRows : undefined),
  );
  const manager = {
    getRepository: (entity: unknown) =>
      entity === FlightPlanTemplate
        ? { createQueryBuilder: () => templateQuery, save: templateSave }
        : entity === FlightPlanTemplateVersionWaypoint
          ? waypointRepository
          : versionRepository,
    query,
  } as unknown as EntityManager;
  const dataSource = {
    transaction: (work: (value: EntityManager) => unknown) => work(manager),
  } as DataSource;
  const flightPlans = {
    getTemplateSourceSnapshot: vi.fn().mockResolvedValue({
      id: 'plan-2',
      reservePercent: '20.00',
      routeComplete: true,
      waypoints: waypointRows.map((row) => ({
        altitudeMeters: row.altitude_meters,
        hoverSeconds: row.hover_seconds,
        id: row.id,
        latitude: row.order === 0 ? 10 : 10.1,
        longitude: row.order === 0 ? 106 : 106.1,
        order: row.order,
        speedMps: row.speed_mps,
        type: row.type,
      })),
    }),
  };
  const geocoding = { reverse: vi.fn().mockResolvedValue({ items: [] }) };
  return {
    flightPlans,
    service: new FlightPlanTemplateVersionService(
      dataSource,
      flightPlans as never,
      geocoding as never,
    ),
    template,
    templateSave,
    waypointUpdate,
    versionRemove,
  };
}

describe('FlightPlanTemplateVersionService', () => {
  it('creates one immutable pending snapshot without changing the public current version', async () => {
    const { service, template } = setupVersionService();

    const result = await service.createPending(principal, template.id, {
      sourceFlightPlanId: 'plan-2',
    });

    expect(result).toMatchObject({
      id: 'version-2',
      isCurrent: false,
      isPending: true,
      versionNumber: 2,
    });
    expect(template.currentVersionId).toBe('version-1');
    expect(template.pendingVersionId).toBe('version-2');
    await expect(
      service.createPending(principal, template.id, { sourceFlightPlanId: 'plan-2' }),
    ).rejects.toBeInstanceOf(FlightPlanTemplatePendingVersionExistsException);
  });

  it('atomically promotes only the pending version and preserves the old version row', async () => {
    const { service, template, versionRemove } = setupVersionService();
    template.pendingVersionId = 'version-2';

    const result = await service.publish(principal, template.id, 'version-2');

    expect(result).toMatchObject({ id: 'version-2', isCurrent: true, isPending: false });
    expect(template.currentVersionId).toBe('version-2');
    expect(template.pendingVersionId).toBeNull();
    expect(versionRemove).not.toHaveBeenCalled();
  });

  it('discards only the pending snapshot and leaves the current version pinned', async () => {
    const { service, template, versionRemove } = setupVersionService();
    template.pendingVersionId = 'version-2';

    await service.discard(principal, template.id, 'version-2');

    expect(template.currentVersionId).toBe('version-1');
    expect(template.pendingVersionId).toBeNull();
    expect(versionRemove).toHaveBeenCalledWith(expect.objectContaining({ id: 'version-2' }));
  });

  it('updates and clears POI only on the owner pending version without changing geometry', async () => {
    const { service, template, waypointUpdate } = setupVersionService();
    template.pendingVersionId = 'version-2';

    const updated = await service.updateWaypointPoi(
      principal,
      template.id,
      'version-2',
      'waypoint-2',
      {
        poi: {
          description: 'Quay panorama hướng biển.',
          title: 'Hải đăng Vũng Tàu',
          type: FlightPlanTemplatePoiType.VIDEO,
        },
      },
    );

    expect(updated.waypoints[1]).toMatchObject({
      latitude: 10.1,
      longitude: 106.1,
      poi: {
        description: 'Quay panorama hướng biển.',
        title: 'Hải đăng Vũng Tàu',
        type: FlightPlanTemplatePoiType.VIDEO,
      },
    });
    expect(waypointUpdate).toHaveBeenCalledWith(
      { id: 'waypoint-2', versionId: 'version-2' },
      expect.objectContaining({ poiType: FlightPlanTemplatePoiType.VIDEO }),
    );

    const cleared = await service.updateWaypointPoi(
      principal,
      template.id,
      'version-2',
      'waypoint-2',
      { poi: null },
    );
    expect(cleared.waypoints[1]?.poi).toBeNull();
  });

  it('rejects current-version mutation and masks a waypoint outside the pending version', async () => {
    const { service, template } = setupVersionService();
    await expect(
      service.updateWaypointPoi(principal, template.id, 'version-1', 'waypoint-1', {
        poi: { description: null, title: 'Điểm cũ', type: FlightPlanTemplatePoiType.SCENIC },
      }),
    ).rejects.toBeInstanceOf(FlightPlanTemplateStateConflictException);

    template.pendingVersionId = 'version-2';
    await expect(
      service.updateWaypointPoi(principal, template.id, 'version-2', 'waypoint-other', {
        poi: { description: null, title: 'Điểm lạ', type: FlightPlanTemplatePoiType.PHOTO },
      }),
    ).rejects.toBeInstanceOf(FlightPlanTemplateVersionNotFoundException);
  });
});
