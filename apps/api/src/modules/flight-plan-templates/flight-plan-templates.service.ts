import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager, In } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import type { WaypointInputDto } from '@api/modules/flight-plans/dto/flight-plan.dto';
import type { FlightPlanResponse } from '@api/modules/flight-plans/dto/flight-plan.response';
import { FlightPlansService } from '@api/modules/flight-plans/flight-plans.service';
import { User } from '@api/modules/users/entities/user.entity';

import type {
  CreateFlightPlanTemplateDto,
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
import { FlightPlanTemplateStatus } from './entities/flight-plan-template.enums';
import { FlightPlanTemplate } from './entities/flight-plan-template.entity';
import { FlightPlanTemplateVersion } from './entities/flight-plan-template-version.entity';
import {
  FlightPlanTemplateNotFoundException,
  FlightPlanTemplateSourceIncompleteException,
  FlightPlanTemplateStateConflictException,
} from './flight-plan-template.exceptions';
import { FlightPlanTemplateWaypointStore } from './flight-plan-template-waypoint.store';

type TemplateListPage = Readonly<{
  items: readonly FlightPlanTemplateListItemResponse[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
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

    return this.dataSource.transaction(async (manager) => {
      const templates = manager.getRepository(FlightPlanTemplate);
      const template = await templates.save(
        templates.create({
          ownerId: principal.userId,
          sourceFlightPlanId: source.id,
          name: input.name,
          description: input.description ?? null,
          status: FlightPlanTemplateStatus.DRAFT,
          currentVersionId: null,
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
          reservePercent: source.reservePercent,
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
    filter: ListFlightPlanTemplatesDto,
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
      return toFlightPlanTemplateResponse(
        template,
        version,
        await this.waypointStore.list(manager, version.id),
        template.ownerId === principal.userId,
        template.owner?.displayName,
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
      const saved = await manager.getRepository(FlightPlanTemplate).save(template);
      const version = await this.loadCurrentVersion(manager, saved);
      return toFlightPlanTemplateResponse(
        saved,
        version,
        await this.waypointStore.list(manager, version.id),
        true,
        saved.owner?.displayName,
      );
    });
  }

  public publish(
    principal: AuthenticatedPrincipal,
    id: FlightPlanTemplateId,
  ): Promise<FlightPlanTemplateResponse> {
    return this.transition(principal, id, 'publish');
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
    filter: ListFlightPlanTemplatesDto,
    mine: boolean,
  ): Promise<TemplateListPage> {
    const query = this.dataSource
      .getRepository(FlightPlanTemplate)
      .createQueryBuilder('template')
      .leftJoinAndSelect('template.owner', 'owner')
      .select(['template', 'owner.id', 'owner.displayName'])
      .where('template.deleted_at IS NULL');
    if (mine) {
      query.andWhere('template.owner_id = :ownerId', { ownerId: principal.userId });
    } else {
      query.andWhere('template.status = :status', { status: FlightPlanTemplateStatus.PUBLISHED });
    }
    if (filter.search !== undefined) {
      query.andWhere('LOWER(template.name) LIKE LOWER(:search)', {
        search: `%${filter.search}%`,
      });
    }
    const total = await query.clone().getCount();
    const templates = await query
      .orderBy('template.updated_at', 'DESC')
      .addOrderBy('template.id', 'DESC')
      .skip((filter.page - 1) * filter.pageSize)
      .take(filter.pageSize)
      .getMany();
    const versions = await this.currentVersions(templates);
    const counts = await this.waypointCounts([...versions.keys()]);
    return {
      items: templates.flatMap((template) => {
        const version =
          template.currentVersionId === null ? undefined : versions.get(template.currentVersionId);
        return version === undefined
          ? []
          : [
              toFlightPlanTemplateListItemResponse(
                template,
                version,
                counts.get(version.id) ?? 0,
                template.ownerId === principal.userId,
                template.owner?.displayName,
              ),
            ];
      }),
      page: filter.page,
      pageSize: filter.pageSize,
      total,
      totalPages: Math.ceil(total / filter.pageSize),
    };
  }

  private async transition(
    principal: AuthenticatedPrincipal,
    id: FlightPlanTemplateId,
    action: 'archive' | 'publish' | 'unpublish',
  ): Promise<FlightPlanTemplateResponse> {
    return this.dataSource.transaction(async (manager) => {
      const template = await this.loadOwnedTemplate(manager, id, principal.userId, true);
      const now = new Date();
      if (action === 'publish') {
        if (template.status === FlightPlanTemplateStatus.PUBLISHED)
          return this.response(manager, template, true);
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
    return toFlightPlanTemplateResponse(
      template,
      version,
      await this.waypointStore.list(manager, version.id),
      isOwner,
      template.owner?.displayName,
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

  private async currentVersions(
    templates: readonly FlightPlanTemplate[],
  ): Promise<ReadonlyMap<string, FlightPlanTemplateVersion>> {
    const ids = templates.flatMap((template) =>
      template.currentVersionId === null ? [] : [template.currentVersionId],
    );
    if (ids.length === 0) return new Map();
    const versions = await this.dataSource
      .getRepository(FlightPlanTemplateVersion)
      .findBy({ id: In(ids) });
    return new Map(versions.map((version) => [version.id, version]));
  }

  private async waypointCounts(
    versionIds: readonly string[],
  ): Promise<ReadonlyMap<string, number>> {
    if (versionIds.length === 0) return new Map();
    const rows = await this.dataSource
      .createQueryBuilder()
      .select('waypoint.version_id', 'versionId')
      .addSelect('COUNT(*)', 'waypointCount')
      .from('flight_plan_template_version_waypoints', 'waypoint')
      .where('waypoint.version_id IN (:...versionIds)', { versionIds })
      .groupBy('waypoint.version_id')
      .getRawMany<Readonly<{ versionId: string; waypointCount: string }>>();
    return new Map(rows.map((row) => [String(row.versionId), Number(row.waypointCount)]));
  }
}
