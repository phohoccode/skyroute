import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager, type SelectQueryBuilder } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import type { WaypointInputDto } from '@api/modules/flight-plans/dto/flight-plan.dto';
import type { FlightPlanResponse } from '@api/modules/flight-plans/dto/flight-plan.response';
import { FlightPlansService } from '@api/modules/flight-plans/flight-plans.service';
import { GeocodingService } from '@api/modules/geocoding/geocoding.service';
import { User } from '@api/modules/users/entities/user.entity';

import type {
  CreateFlightPlanTemplateDto,
  DiscoverFlightPlanTemplatesDto,
  FlightPlanTemplateId,
  ListFlightPlanTemplatesDto,
  UpdateFlightPlanTemplateDto,
  UseFlightPlanTemplateDto,
} from './dto/flight-plan-template.dto';
import {
  toFlightPlanTemplateListItemResponse,
  toFlightPlanTemplateResponse,
  type FlightPlanTemplateListItemResponse,
  type FlightPlanTemplateResponse,
} from './dto/flight-plan-template.response';
import {
  FlightPlanTemplateDiscoverySort,
  FlightPlanTemplateStatus,
} from './entities/flight-plan-template.enums';
import { FlightPlanTemplate } from './entities/flight-plan-template.entity';
import { FlightPlanTemplateVersion } from './entities/flight-plan-template-version.entity';
import {
  FlightPlanTemplateNotFoundException,
  FlightPlanTemplateSourceIncompleteException,
  FlightPlanTemplateStateConflictException,
} from './flight-plan-template.exceptions';
import { FlightPlanTemplateWaypointStore } from './flight-plan-template-waypoint.store';
import { calculateTemplateRouteSummary, type TemplateRouteSummary } from './template-route-summary';
import {
  addTemplateLibraryMetrics,
  loadTemplateMetrics,
  templateMetricsFromRaw,
} from './template-library-metrics';
import { addTemplatePoiCount, templatePoiCountFromRaw } from './template-poi-count';

type TemplateListPage = Readonly<{
  items: readonly FlightPlanTemplateListItemResponse[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}>;

type TemplateLocation = Readonly<{
  locality: string | null;
  locationLabel: string;
  region: string | null;
}>;

function toWaypointInput(waypoint: FlightPlanResponse['waypoints'][number]): WaypointInputDto {
  return {
    order: waypoint.order,
    latitude: waypoint.latitude,
    longitude: waypoint.longitude,
    altitudeMeters: Number(waypoint.altitudeMeters),
    speedMps: Number(waypoint.speedMps),
    hoverSeconds: Number(waypoint.hoverSeconds),
    type: waypoint.type,
  };
}

@Injectable()
export class FlightPlanTemplatesService {
  private readonly waypointStore = new FlightPlanTemplateWaypointStore();

  public constructor(
    private readonly dataSource: DataSource,
    private readonly flightPlans: FlightPlansService,
    private readonly geocoding: GeocodingService,
  ) {}

  public async create(
    principal: AuthenticatedPrincipal,
    input: CreateFlightPlanTemplateDto,
  ): Promise<FlightPlanTemplateResponse> {
    const source = await this.flightPlans.getTemplateSourceSnapshot(
      principal,
      input.sourceFlightPlanId,
    );
    if (!source.routeComplete) throw new FlightPlanTemplateSourceIncompleteException();
    const waypoints = source.waypoints.map(toWaypointInput);
    const summary = calculateTemplateRouteSummary(waypoints);
    const location = await this.resolveLocation(summary);

    return this.dataSource.transaction(async (manager) => {
      const templates = manager.getRepository(FlightPlanTemplate);
      const template = await templates.save(
        templates.create({
          ownerId: principal.userId,
          sourceFlightPlanId: source.id,
          name: input.name,
          description: input.description ?? null,
          category: input.category,
          locationLabel: location?.locationLabel ?? null,
          locality: location?.locality ?? null,
          region: location?.region ?? null,
          status: FlightPlanTemplateStatus.DRAFT,
          currentVersionId: null,
          pendingVersionId: null,
          publishedAt: null,
          archivedAt: null,
          deletedAt: null,
        }),
      );
      const versions = manager.getRepository(FlightPlanTemplateVersion);
      const version = await versions.save(
        versions.create({
          templateId: template.id,
          versionNumber: 1,
          sourceFlightPlanId: source.id,
          reservePercent: source.reservePercent,
          routeDistanceMeters: summary.routeDistanceMeters.toFixed(3),
          routeDurationSeconds: summary.routeDurationSeconds.toFixed(3),
          waypointCount: summary.waypointCount,
          centroidLatitude: summary.centroidLatitude.toFixed(7),
          centroidLongitude: summary.centroidLongitude.toFixed(7),
          routeBounds: summary.routeBounds,
        }),
      );
      await this.waypointStore.replace(manager, version.id, waypoints);
      template.currentVersionId = version.id;
      const saved = await templates.save(template);
      return toFlightPlanTemplateResponse(
        saved,
        version,
        await this.waypointStore.list(manager, version.id),
        true,
        await this.loadAuthorDisplayName(manager, saved.ownerId),
      );
    });
  }

  public list(
    principal: AuthenticatedPrincipal,
    filter: DiscoverFlightPlanTemplatesDto,
  ): Promise<TemplateListPage> {
    return this.listByVisibility(principal, filter, false);
  }

  public listMine(
    principal: AuthenticatedPrincipal,
    filter: ListFlightPlanTemplatesDto,
  ): Promise<TemplateListPage> {
    return this.listByVisibility(principal, filter, true);
  }

  public async getById(
    principal: AuthenticatedPrincipal,
    id: FlightPlanTemplateId,
  ): Promise<FlightPlanTemplateResponse> {
    return this.dataSource.transaction(async (manager) => {
      const template = await this.loadVisibleTemplate(manager, id, principal.userId, false);
      const version = await this.loadCurrentVersion(manager, template);
      const metrics = await loadTemplateMetrics(manager, template.id, principal.userId);
      return toFlightPlanTemplateResponse(
        template,
        version,
        await this.waypointStore.list(manager, version.id),
        template.ownerId === principal.userId,
        template.owner?.displayName,
        metrics.useCount,
        metrics.saveCount,
        metrics.savedByCurrentUser,
        metrics.usedByCurrentUser,
        metrics.confirmedFlightCount,
        metrics.averageRating,
        metrics.ratingCount,
        metrics.reviewCount,
      );
    });
  }

  public async update(
    principal: AuthenticatedPrincipal,
    id: FlightPlanTemplateId,
    input: UpdateFlightPlanTemplateDto,
  ): Promise<FlightPlanTemplateResponse> {
    return this.dataSource.transaction(async (manager) => {
      const template = await this.loadOwnedTemplate(manager, id, principal.userId, true);
      this.assertMutable(template);
      if (input.name !== undefined) template.name = input.name;
      if (input.description !== undefined) template.description = input.description;
      if (input.category !== undefined) template.category = input.category;
      const saved = await manager.getRepository(FlightPlanTemplate).save(template);
      const version = await this.loadCurrentVersion(manager, saved);
      const metrics = await loadTemplateMetrics(manager, saved.id, principal.userId);
      return toFlightPlanTemplateResponse(
        saved,
        version,
        await this.waypointStore.list(manager, version.id),
        true,
        saved.owner?.displayName,
        metrics.useCount,
        metrics.saveCount,
        metrics.savedByCurrentUser,
        metrics.usedByCurrentUser,
        metrics.confirmedFlightCount,
        metrics.averageRating,
        metrics.ratingCount,
        metrics.reviewCount,
      );
    });
  }

  public async publish(
    principal: AuthenticatedPrincipal,
    id: FlightPlanTemplateId,
  ): Promise<FlightPlanTemplateResponse> {
    return this.transition(
      principal,
      id,
      'publish',
      await this.resolveLocationForPublish(principal, id),
    );
  }

  public unpublish(
    principal: AuthenticatedPrincipal,
    id: FlightPlanTemplateId,
  ): Promise<FlightPlanTemplateResponse> {
    return this.transition(principal, id, 'unpublish');
  }

  public archive(
    principal: AuthenticatedPrincipal,
    id: FlightPlanTemplateId,
  ): Promise<FlightPlanTemplateResponse> {
    return this.transition(principal, id, 'archive');
  }

  public async delete(principal: AuthenticatedPrincipal, id: FlightPlanTemplateId): Promise<void> {
    await this.archive(principal, id);
  }

  public async use(
    principal: AuthenticatedPrincipal,
    id: FlightPlanTemplateId,
    input: UseFlightPlanTemplateDto,
  ): Promise<FlightPlanResponse> {
    return this.dataSource.transaction(async (manager) => {
      const template = await this.loadVisibleTemplate(manager, id, principal.userId, true);
      const isOwner = template.ownerId === principal.userId;
      if (
        (isOwner &&
          template.status !== FlightPlanTemplateStatus.DRAFT &&
          template.status !== FlightPlanTemplateStatus.PUBLISHED) ||
        (!isOwner && template.status !== FlightPlanTemplateStatus.PUBLISHED)
      ) {
        throw new FlightPlanTemplateNotFoundException();
      }
      const version = await this.loadCurrentVersion(manager, template);
      const storedWaypoints = await this.waypointStore.list(manager, version.id);
      const { waypoints: requestedWaypoints, ...planInput } = input;
      return this.flightPlans.createFromTemplate(
        principal,
        template.id,
        version.id,
        {
          ...planInput,
          reservePercent: planInput.reservePercent ?? Number(version.reservePercent),
        },
        requestedWaypoints ?? storedWaypoints.map(toWaypointInput),
        manager,
      );
    });
  }

  private async listByVisibility(
    principal: AuthenticatedPrincipal,
    filter: DiscoverFlightPlanTemplatesDto | ListFlightPlanTemplatesDto,
    mine: boolean,
  ): Promise<TemplateListPage> {
    const query = this.dataSource
      .getRepository(FlightPlanTemplate)
      .createQueryBuilder('template')
      .leftJoinAndSelect('template.owner', 'owner')
      .innerJoinAndSelect('template.currentVersion', 'version')
      .select(['template', 'owner.id', 'owner.displayName', 'version'])
      .where('template.deleted_at IS NULL');
    addTemplateLibraryMetrics(query, principal.userId);
    addTemplatePoiCount(query);
    if (mine) {
      query.andWhere('template.owner_id = :ownerId', { ownerId: principal.userId });
      const mineFilter = filter as ListFlightPlanTemplatesDto;
      if (mineFilter.search !== undefined) {
        query.andWhere('LOCATE(:search, template.name) > 0', { search: mineFilter.search });
      }
    } else {
      query.andWhere('template.status = :status', { status: FlightPlanTemplateStatus.PUBLISHED });
      this.applyDiscoveryFilters(query, filter as DiscoverFlightPlanTemplatesDto);
    }
    const total = await query.clone().getCount();
    if (mine) {
      query.orderBy('template.updated_at', 'DESC').addOrderBy('template.id', 'DESC');
    } else {
      const discovery = filter as DiscoverFlightPlanTemplatesDto;
      if (discovery.sort === FlightPlanTemplateDiscoverySort.MOST_USED) {
        query.orderBy('useCount', 'DESC');
      } else if (discovery.sort === FlightPlanTemplateDiscoverySort.MOST_SAVED) {
        query.orderBy('saveCount', 'DESC');
      } else {
        query.orderBy('template.published_at', 'DESC');
      }
      query.addOrderBy('template.published_at', 'DESC').addOrderBy('template.id', 'DESC');
    }
    const page = await query
      .skip((filter.page - 1) * filter.pageSize)
      .take(filter.pageSize)
      .getRawAndEntities();
    return {
      items: page.entities.flatMap((template, index) => {
        if (template.currentVersion === null) return [];
        const metrics = templateMetricsFromRaw(
          page.raw[index] as Readonly<Record<string, unknown>> | undefined,
        );
        const poiCount = templatePoiCountFromRaw(
          page.raw[index] as Readonly<Record<string, unknown>> | undefined,
        );
        return [
          toFlightPlanTemplateListItemResponse(
            template,
            template.currentVersion,
            template.currentVersion.waypointCount,
            template.ownerId === principal.userId,
            template.owner?.displayName,
            metrics.useCount,
            metrics.saveCount,
            metrics.savedByCurrentUser,
            metrics.usedByCurrentUser,
            poiCount,
            metrics.confirmedFlightCount,
            metrics.averageRating,
            metrics.ratingCount,
            metrics.reviewCount,
          ),
        ];
      }),
      page: filter.page,
      pageSize: filter.pageSize,
      total,
      totalPages: Math.ceil(total / filter.pageSize),
    };
  }

  private applyDiscoveryFilters(
    query: SelectQueryBuilder<FlightPlanTemplate>,
    filter: DiscoverFlightPlanTemplatesDto,
  ): void {
    if (filter.q !== undefined) {
      query.andWhere(
        `(LOCATE(:query, template.name) > 0
          OR LOCATE(:query, COALESCE(template.location_label, '')) > 0
          OR LOCATE(:query, COALESCE(template.locality, '')) > 0
          OR LOCATE(:query, COALESCE(template.region, '')) > 0)`,
        { query: filter.q },
      );
    }
    if (filter.category !== undefined) {
      query.andWhere('template.category = :category', { category: filter.category });
    }
    if (filter.minDistanceMeters !== undefined) {
      query.andWhere('version.route_distance_meters >= :minDistanceMeters', {
        minDistanceMeters: filter.minDistanceMeters,
      });
    }
    if (filter.maxDistanceMeters !== undefined) {
      query.andWhere('version.route_distance_meters <= :maxDistanceMeters', {
        maxDistanceMeters: filter.maxDistanceMeters,
      });
    }
    if (filter.minDurationSeconds !== undefined) {
      query.andWhere('version.route_duration_seconds >= :minDurationSeconds', {
        minDurationSeconds: filter.minDurationSeconds,
      });
    }
    if (filter.maxDurationSeconds !== undefined) {
      query.andWhere('version.route_duration_seconds <= :maxDurationSeconds', {
        maxDurationSeconds: filter.maxDurationSeconds,
      });
    }
  }

  private async transition(
    principal: AuthenticatedPrincipal,
    id: FlightPlanTemplateId,
    action: 'archive' | 'publish' | 'unpublish',
    location: TemplateLocation | null = null,
  ): Promise<FlightPlanTemplateResponse> {
    return this.dataSource.transaction(async (manager) => {
      const template = await this.loadOwnedTemplate(manager, id, principal.userId, true);
      const now = new Date();
      if (action === 'publish') {
        const locationChanged = location !== null && template.locationLabel === null;
        if (locationChanged) {
          template.locationLabel = location.locationLabel;
          template.locality = location.locality;
          template.region = location.region;
        }
        if (template.status === FlightPlanTemplateStatus.PUBLISHED) {
          return this.response(
            manager,
            locationChanged
              ? await manager.getRepository(FlightPlanTemplate).save(template)
              : template,
            true,
          );
        }
        if (template.status !== FlightPlanTemplateStatus.DRAFT)
          throw new FlightPlanTemplateStateConflictException();
        template.status = FlightPlanTemplateStatus.PUBLISHED;
        template.publishedAt = now;
      } else if (action === 'unpublish') {
        if (template.status === FlightPlanTemplateStatus.DRAFT)
          return this.response(manager, template, true);
        if (template.status !== FlightPlanTemplateStatus.PUBLISHED)
          throw new FlightPlanTemplateStateConflictException();
        template.status = FlightPlanTemplateStatus.DRAFT;
        template.publishedAt = null;
      } else {
        if (template.status === FlightPlanTemplateStatus.ARCHIVED)
          return this.response(manager, template, true);
        if (
          template.status !== FlightPlanTemplateStatus.DRAFT &&
          template.status !== FlightPlanTemplateStatus.PUBLISHED
        ) {
          throw new FlightPlanTemplateStateConflictException();
        }
        template.status = FlightPlanTemplateStatus.ARCHIVED;
        template.archivedAt = now;
        template.publishedAt = null;
      }
      return this.response(
        manager,
        await manager.getRepository(FlightPlanTemplate).save(template),
        true,
      );
    });
  }

  private async response(
    manager: EntityManager,
    template: FlightPlanTemplate,
    isOwner: boolean,
  ): Promise<FlightPlanTemplateResponse> {
    const version = await this.loadCurrentVersion(manager, template);
    const metrics = await loadTemplateMetrics(manager, template.id, template.ownerId);
    return toFlightPlanTemplateResponse(
      template,
      version,
      await this.waypointStore.list(manager, version.id),
      isOwner,
      template.owner?.displayName,
      metrics.useCount,
      metrics.saveCount,
      metrics.savedByCurrentUser,
      metrics.usedByCurrentUser,
      metrics.confirmedFlightCount,
      metrics.averageRating,
      metrics.ratingCount,
      metrics.reviewCount,
    );
  }

  private assertMutable(template: FlightPlanTemplate): void {
    if (
      template.status === FlightPlanTemplateStatus.ARCHIVED ||
      template.status === FlightPlanTemplateStatus.HIDDEN
    ) {
      throw new FlightPlanTemplateStateConflictException();
    }
  }

  private async loadOwnedTemplate(
    manager: EntityManager,
    id: string,
    ownerId: string,
    lock: boolean,
  ): Promise<FlightPlanTemplate> {
    const query = manager
      .getRepository(FlightPlanTemplate)
      .createQueryBuilder('template')
      .leftJoinAndSelect('template.owner', 'owner')
      .select(['template', 'owner.id', 'owner.displayName'])
      .where('template.id = :id', { id })
      .andWhere('template.owner_id = :ownerId', { ownerId })
      .andWhere('template.deleted_at IS NULL');
    if (lock) query.setLock('pessimistic_write');
    const template = await query.getOne();
    if (template === null) throw new FlightPlanTemplateNotFoundException();
    return template;
  }

  private async loadVisibleTemplate(
    manager: EntityManager,
    id: string,
    userId: string,
    lock: boolean,
  ): Promise<FlightPlanTemplate> {
    const query = manager
      .getRepository(FlightPlanTemplate)
      .createQueryBuilder('template')
      .leftJoinAndSelect('template.owner', 'owner')
      .select(['template', 'owner.id', 'owner.displayName'])
      .where('template.id = :id', { id })
      .andWhere('template.deleted_at IS NULL')
      .andWhere('(template.owner_id = :userId OR template.status = :published)', {
        userId,
        published: FlightPlanTemplateStatus.PUBLISHED,
      });
    if (lock) query.setLock('pessimistic_read');
    const template = await query.getOne();
    if (template === null) throw new FlightPlanTemplateNotFoundException();
    return template;
  }

  private async loadCurrentVersion(
    manager: EntityManager,
    template: FlightPlanTemplate,
  ): Promise<FlightPlanTemplateVersion> {
    if (template.currentVersionId === null) throw new FlightPlanTemplateNotFoundException();
    const version = await manager.getRepository(FlightPlanTemplateVersion).findOneBy({
      id: template.currentVersionId,
      templateId: template.id,
    });
    if (version === null) throw new FlightPlanTemplateNotFoundException();
    return version;
  }

  private async loadAuthorDisplayName(
    manager: EntityManager,
    ownerId: string,
  ): Promise<string | undefined> {
    const owner = await manager.getRepository(User).findOne({
      select: { displayName: true },
      where: { id: ownerId },
    });
    return owner?.displayName;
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

  private async resolveLocationForPublish(
    principal: AuthenticatedPrincipal,
    id: string,
  ): Promise<TemplateLocation | null> {
    const summary = await this.dataSource.transaction(async (manager) => {
      const template = await this.loadOwnedTemplate(manager, id, principal.userId, false);
      if (template.locationLabel !== null) return null;
      const version = await this.loadCurrentVersion(manager, template);
      return {
        centroidLatitude: Number(version.centroidLatitude),
        centroidLongitude: Number(version.centroidLongitude),
        routeBounds: version.routeBounds,
        routeDistanceMeters: Number(version.routeDistanceMeters),
        routeDurationSeconds: Number(version.routeDurationSeconds),
        waypointCount: version.waypointCount,
      } satisfies TemplateRouteSummary;
    });
    return summary === null ? null : this.resolveLocation(summary);
  }
}
