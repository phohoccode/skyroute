import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import type { WaypointInputDto } from '@api/modules/flight-plans/dto/flight-plan.dto';
import type { FlightPlanResponse } from '@api/modules/flight-plans/dto/flight-plan.response';
import { FlightPlansService } from '@api/modules/flight-plans/flight-plans.service';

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
import { FlightPlanTemplate } from './entities/flight-plan-template.entity';
import {
  FlightPlanTemplateNotFoundException,
  FlightPlanTemplateSourceIncompleteException,
} from './flight-plan-template.exceptions';
import { FlightPlanTemplateWaypointStore } from './flight-plan-template-waypoint.store';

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
      const template = await manager.getRepository(FlightPlanTemplate).save(
        manager.getRepository(FlightPlanTemplate).create({
          ownerId: principal.userId,
          sourceFlightPlanId: source.id,
          name: input.name,
          description: input.description ?? null,
          reservePercent: source.reservePercent,
          deletedAt: null,
        }),
      );
      await this.waypointStore.replace(manager, template.id, waypoints);
      return toFlightPlanTemplateResponse(
        template,
        await this.waypointStore.list(manager, template.id),
      );
    });
  }

  public async list(
    principal: AuthenticatedPrincipal,
    filter: ListFlightPlanTemplatesDto,
  ): Promise<
    Readonly<{
      items: readonly FlightPlanTemplateListItemResponse[];
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    }>
  > {
    const query = this.dataSource
      .getRepository(FlightPlanTemplate)
      .createQueryBuilder('template')
      .where('template.owner_id = :ownerId', { ownerId: principal.userId })
      .andWhere('template.deleted_at IS NULL');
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
    const counts = await this.waypointCounts(templates.map((template) => template.id));
    return {
      items: templates.map((template) =>
        toFlightPlanTemplateListItemResponse(template, counts.get(template.id) ?? 0),
      ),
      page: filter.page,
      pageSize: filter.pageSize,
      total,
      totalPages: Math.ceil(total / filter.pageSize),
    };
  }

  public async getById(
    principal: AuthenticatedPrincipal,
    id: FlightPlanTemplateId,
  ): Promise<FlightPlanTemplateResponse> {
    return this.dataSource.transaction(async (manager) => {
      const template = await this.loadOwnedTemplate(manager, id, principal.userId, false);
      return toFlightPlanTemplateResponse(
        template,
        await this.waypointStore.list(manager, template.id),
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
      if (input.name !== undefined) template.name = input.name;
      if (input.description !== undefined) template.description = input.description;
      const saved = await manager.getRepository(FlightPlanTemplate).save(template);
      return toFlightPlanTemplateResponse(saved, await this.waypointStore.list(manager, id));
    });
  }

  public async delete(principal: AuthenticatedPrincipal, id: FlightPlanTemplateId): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const template = await this.loadOwnedTemplate(manager, id, principal.userId, true);
      template.deletedAt = new Date();
      await manager.getRepository(FlightPlanTemplate).save(template);
    });
  }

  public async use(
    principal: AuthenticatedPrincipal,
    id: FlightPlanTemplateId,
    input: UseFlightPlanTemplateDto,
  ): Promise<FlightPlanResponse> {
    const snapshot = await this.getById(principal, id);
    const { waypoints: requestedWaypoints, ...planInput } = input;
    return this.flightPlans.createFromTemplate(
      principal,
      snapshot.id,
      {
        ...planInput,
        reservePercent: planInput.reservePercent ?? Number(snapshot.reservePercent),
      },
      requestedWaypoints ?? snapshot.waypoints.map(toWaypointInput),
    );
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
      .where('template.id = :id', { id })
      .andWhere('template.owner_id = :ownerId', { ownerId })
      .andWhere('template.deleted_at IS NULL');
    if (lock) query.setLock('pessimistic_write');
    const template = await query.getOne();
    if (template === null) throw new FlightPlanTemplateNotFoundException();
    return template;
  }

  private async waypointCounts(ids: readonly string[]): Promise<ReadonlyMap<string, number>> {
    if (ids.length === 0) return new Map();
    const rows = await this.dataSource
      .createQueryBuilder()
      .select('waypoint.template_id', 'templateId')
      .addSelect('COUNT(*)', 'waypointCount')
      .from('flight_plan_template_waypoints', 'waypoint')
      .where('waypoint.template_id IN (:...ids)', { ids })
      .groupBy('waypoint.template_id')
      .getRawMany<Readonly<{ templateId: string; waypointCount: string }>>();
    return new Map(rows.map((row) => [String(row.templateId), Number(row.waypointCount)]));
  }
}
