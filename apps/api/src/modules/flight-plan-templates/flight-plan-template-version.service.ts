import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import type { WaypointInputDto } from '@api/modules/flight-plans/dto/flight-plan.dto';
import type { FlightPlanResponse } from '@api/modules/flight-plans/dto/flight-plan.response';
import { FlightPlansService } from '@api/modules/flight-plans/flight-plans.service';
import { GeocodingService } from '@api/modules/geocoding/geocoding.service';

import type {
  CreateFlightPlanTemplateVersionDto,
  FlightPlanTemplateId,
  FlightPlanTemplateVersionId,
  FlightPlanTemplateWaypointId,
  UpdateFlightPlanTemplateWaypointPoiDto,
} from './dto/flight-plan-template.dto';
import {
  toFlightPlanTemplateVersionListItemResponse,
  toFlightPlanTemplateVersionResponse,
  type FlightPlanTemplateVersionListItemResponse,
  type FlightPlanTemplateVersionResponse,
} from './dto/flight-plan-template.response';
import { FlightPlanTemplateStatus } from './entities/flight-plan-template.enums';
import { FlightPlanTemplate } from './entities/flight-plan-template.entity';
import { FlightPlanTemplateVersion } from './entities/flight-plan-template-version.entity';
import { FlightPlanTemplateVersionWaypoint } from './entities/flight-plan-template-version-waypoint.entity';
import {
  FlightPlanTemplateNotFoundException,
  FlightPlanTemplatePendingVersionExistsException,
  FlightPlanTemplateSourceIncompleteException,
  FlightPlanTemplateStateConflictException,
  FlightPlanTemplateVersionNotFoundException,
} from './flight-plan-template.exceptions';
import { FlightPlanTemplateWaypointStore } from './flight-plan-template-waypoint.store';
import {
  loadConfirmedFlightCount,
  loadConfirmedFlightCountsByVersion,
} from './template-library-metrics';
import { calculateTemplateRouteSummary, type TemplateRouteSummary } from './template-route-summary';

type TemplateLocation = Readonly<{
  locality: string | null;
  locationLabel: string;
  region: string | null;
}>;

function toWaypointInput(waypoint: FlightPlanResponse['waypoints'][number]): WaypointInputDto {
  return {
    altitudeMeters: Number(waypoint.altitudeMeters),
    hoverSeconds: Number(waypoint.hoverSeconds),
    latitude: waypoint.latitude,
    longitude: waypoint.longitude,
    order: waypoint.order,
    speedMps: Number(waypoint.speedMps),
    type: waypoint.type,
  };
}

@Injectable()
export class FlightPlanTemplateVersionService {
  private readonly waypointStore = new FlightPlanTemplateWaypointStore();

  public constructor(
    private readonly dataSource: DataSource,
    private readonly flightPlans: FlightPlansService,
    private readonly geocoding: GeocodingService,
  ) {}

  public async createPending(
    principal: AuthenticatedPrincipal,
    templateId: FlightPlanTemplateId,
    input: CreateFlightPlanTemplateVersionDto,
  ): Promise<FlightPlanTemplateVersionResponse> {
    const source = await this.flightPlans.getTemplateSourceSnapshot(
      principal,
      input.sourceFlightPlanId,
    );
    if (!source.routeComplete) throw new FlightPlanTemplateSourceIncompleteException();
    const waypoints = source.waypoints.map(toWaypointInput);
    const summary = calculateTemplateRouteSummary(waypoints);
    return this.dataSource.transaction(async (manager) => {
      const template = await this.loadOwnedTemplate(manager, templateId, principal.userId, true);
      this.assertVersionMutable(template);
      if (template.pendingVersionId !== null) {
        throw new FlightPlanTemplatePendingVersionExistsException();
      }
      const maximum = await manager
        .getRepository(FlightPlanTemplateVersion)
        .createQueryBuilder('version')
        .select('COALESCE(MAX(version.version_number), 0)', 'maximum')
        .where('version.template_id = :templateId', { templateId: template.id })
        .getRawOne<Readonly<{ maximum: string | number }>>();
      const versions = manager.getRepository(FlightPlanTemplateVersion);
      const version = await versions.save(
        versions.create({
          centroidLatitude: summary.centroidLatitude.toFixed(7),
          centroidLongitude: summary.centroidLongitude.toFixed(7),
          reservePercent: source.reservePercent,
          routeBounds: summary.routeBounds,
          routeDistanceMeters: summary.routeDistanceMeters.toFixed(3),
          routeDurationSeconds: summary.routeDurationSeconds.toFixed(3),
          sourceFlightPlanId: source.id,
          templateId: template.id,
          versionNumber: Number(maximum?.maximum ?? 0) + 1,
          waypointCount: summary.waypointCount,
        }),
      );
      await this.waypointStore.replace(manager, version.id, waypoints);
      template.pendingVersionId = version.id;
      await manager.getRepository(FlightPlanTemplate).save(template);
      return toFlightPlanTemplateVersionResponse(
        version,
        template,
        await this.waypointStore.list(manager, version.id),
      );
    });
  }

  public async list(
    principal: AuthenticatedPrincipal,
    templateId: FlightPlanTemplateId,
  ): Promise<readonly FlightPlanTemplateVersionListItemResponse[]> {
    return this.dataSource.transaction(async (manager) => {
      const template = await this.loadOwnedTemplate(manager, templateId, principal.userId, false);
      const versions = await manager.getRepository(FlightPlanTemplateVersion).find({
        order: { versionNumber: 'DESC', id: 'DESC' },
        where: { templateId: template.id },
      });
      const versionIds = versions.map((version) => version.id);
      const [poiCounts, confirmedFlightCounts] = await Promise.all([
        this.loadPoiCounts(manager, versionIds),
        loadConfirmedFlightCountsByVersion(manager, template.id, versionIds),
      ]);
      return versions.map((version) =>
        toFlightPlanTemplateVersionListItemResponse(
          version,
          template,
          poiCounts.get(version.id) ?? 0,
          confirmedFlightCounts.get(version.id) ?? 0,
        ),
      );
    });
  }

  public async getById(
    principal: AuthenticatedPrincipal,
    templateId: FlightPlanTemplateId,
    versionId: FlightPlanTemplateVersionId,
  ): Promise<FlightPlanTemplateVersionResponse> {
    return this.dataSource.transaction(async (manager) => {
      const template = await this.loadOwnedTemplate(manager, templateId, principal.userId, false);
      const version = await this.loadVersion(manager, template.id, versionId);
      return toFlightPlanTemplateVersionResponse(
        version,
        template,
        await this.waypointStore.list(manager, version.id),
        await loadConfirmedFlightCount(manager, {
          templateId: template.id,
          versionId: version.id,
        }),
      );
    });
  }

  public async publish(
    principal: AuthenticatedPrincipal,
    templateId: FlightPlanTemplateId,
    versionId: FlightPlanTemplateVersionId,
  ): Promise<FlightPlanTemplateVersionResponse> {
    const summary = await this.dataSource.transaction(async (manager) => {
      const template = await this.loadOwnedTemplate(manager, templateId, principal.userId, false);
      if (template.pendingVersionId !== versionId) {
        throw new FlightPlanTemplateVersionNotFoundException();
      }
      return this.summary(await this.loadVersion(manager, template.id, versionId));
    });
    const location = await this.resolveLocation(summary);
    return this.dataSource.transaction(async (manager) => {
      const template = await this.loadOwnedTemplate(manager, templateId, principal.userId, true);
      this.assertVersionMutable(template);
      if (template.status === FlightPlanTemplateStatus.HIDDEN) {
        throw new FlightPlanTemplateStateConflictException(
          'A hidden template route version cannot be published',
        );
      }
      if (template.pendingVersionId !== versionId) {
        throw new FlightPlanTemplateVersionNotFoundException();
      }
      const version = await this.loadVersion(manager, template.id, versionId);
      template.currentVersionId = version.id;
      template.pendingVersionId = null;
      if (location !== null) {
        template.locationLabel = location.locationLabel;
        template.locality = location.locality;
        template.region = location.region;
      }
      await manager.getRepository(FlightPlanTemplate).save(template);
      return toFlightPlanTemplateVersionResponse(
        version,
        template,
        await this.waypointStore.list(manager, version.id),
      );
    });
  }

  public async updateWaypointPoi(
    principal: AuthenticatedPrincipal,
    templateId: FlightPlanTemplateId,
    versionId: FlightPlanTemplateVersionId,
    waypointId: FlightPlanTemplateWaypointId,
    input: UpdateFlightPlanTemplateWaypointPoiDto,
  ): Promise<FlightPlanTemplateVersionResponse> {
    return this.dataSource.transaction(async (manager) => {
      const template = await this.loadOwnedTemplate(manager, templateId, principal.userId, true);
      this.assertVersionMutable(template);
      await this.loadVersion(manager, template.id, versionId);
      if (template.pendingVersionId !== versionId) {
        throw new FlightPlanTemplateStateConflictException(
          'Only a pending flight plan template version can update point-of-interest metadata',
        );
      }
      const poi = input.poi;
      const result = await manager.getRepository(FlightPlanTemplateVersionWaypoint).update(
        { id: waypointId, versionId },
        {
          poiDescription: poi?.description ?? null,
          poiTitle: poi?.title ?? null,
          poiType: poi?.type ?? null,
        },
      );
      if (result.affected !== 1) throw new FlightPlanTemplateVersionNotFoundException();
      const version = await this.loadVersion(manager, template.id, versionId);
      return toFlightPlanTemplateVersionResponse(
        version,
        template,
        await this.waypointStore.list(manager, version.id),
      );
    });
  }

  public async discard(
    principal: AuthenticatedPrincipal,
    templateId: FlightPlanTemplateId,
    versionId: FlightPlanTemplateVersionId,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const template = await this.loadOwnedTemplate(manager, templateId, principal.userId, true);
      this.assertVersionMutable(template);
      if (template.pendingVersionId !== versionId) {
        throw new FlightPlanTemplateVersionNotFoundException();
      }
      const version = await this.loadVersion(manager, template.id, versionId);
      template.pendingVersionId = null;
      await manager.getRepository(FlightPlanTemplate).save(template);
      await manager.getRepository(FlightPlanTemplateVersion).remove(version);
    });
  }

  private async loadOwnedTemplate(
    manager: EntityManager,
    templateId: string,
    ownerId: string,
    lock: boolean,
  ): Promise<FlightPlanTemplate> {
    const query = manager
      .getRepository(FlightPlanTemplate)
      .createQueryBuilder('template')
      .where('template.id = :templateId', { templateId })
      .andWhere('template.owner_id = :ownerId', { ownerId })
      .andWhere('template.deleted_at IS NULL');
    if (lock) query.setLock('pessimistic_write');
    const template = await query.getOne();
    if (template === null) throw new FlightPlanTemplateNotFoundException();
    return template;
  }

  private async loadVersion(
    manager: EntityManager,
    templateId: string,
    versionId: string,
  ): Promise<FlightPlanTemplateVersion> {
    const version = await manager.getRepository(FlightPlanTemplateVersion).findOneBy({
      id: versionId,
      templateId,
    });
    if (version === null) throw new FlightPlanTemplateVersionNotFoundException();
    return version;
  }

  private assertVersionMutable(template: FlightPlanTemplate): void {
    if (template.status === FlightPlanTemplateStatus.ARCHIVED) {
      throw new FlightPlanTemplateStateConflictException();
    }
  }

  private summary(version: FlightPlanTemplateVersion): TemplateRouteSummary {
    return {
      centroidLatitude: Number(version.centroidLatitude),
      centroidLongitude: Number(version.centroidLongitude),
      routeBounds: version.routeBounds,
      routeDistanceMeters: Number(version.routeDistanceMeters),
      routeDurationSeconds: Number(version.routeDurationSeconds),
      waypointCount: version.waypointCount,
    };
  }

  private async loadPoiCounts(
    manager: EntityManager,
    versionIds: readonly string[],
  ): Promise<ReadonlyMap<string, number>> {
    if (versionIds.length === 0) return new Map();
    const rows = await manager
      .getRepository(FlightPlanTemplateVersionWaypoint)
      .createQueryBuilder('waypoint')
      .select('waypoint.version_id', 'versionId')
      .addSelect('COUNT(*)', 'poiCount')
      .where('waypoint.version_id IN (:...versionIds)', { versionIds })
      .andWhere('waypoint.poi_type IS NOT NULL')
      .groupBy('waypoint.version_id')
      .getRawMany<Readonly<{ poiCount: string | number; versionId: string | number }>>();
    return new Map(rows.map((row) => [String(row.versionId), Number(row.poiCount)]));
  }

  private async resolveLocation(summary: TemplateRouteSummary): Promise<TemplateLocation | null> {
    try {
      const item = (
        await this.geocoding.reverse({
          latitude: summary.centroidLatitude,
          longitude: summary.centroidLongitude,
        })
      ).items[0];
      return item === undefined
        ? null
        : {
            locality: item.locality,
            locationLabel: item.displayName,
            region: item.region,
          };
    } catch {
      return null;
    }
  }
}
