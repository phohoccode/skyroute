import { Injectable } from '@nestjs/common';
import { DataSource, In, type SelectQueryBuilder } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';

import type { ListFlightPlanTemplatesDto } from './dto/flight-plan-template.dto';
import {
  toFlightPlanTemplateListItemResponse,
  type SavedFlightPlanTemplateListItemResponse,
  type UsedFlightPlanTemplateListItemResponse,
} from './dto/flight-plan-template.response';
import { SavedFlightPlanTemplate } from './entities/saved-flight-plan-template.entity';
import { FlightPlanTemplateStatus } from './entities/flight-plan-template.enums';
import { FlightPlanTemplate } from './entities/flight-plan-template.entity';
import { FlightPlanTemplateVersion } from './entities/flight-plan-template-version.entity';
import {
  FlightPlanTemplateNotFoundException,
  FlightPlanTemplateSaveNotAllowedException,
} from './flight-plan-template.exceptions';
import { addTemplateLibraryMetrics, templateMetricsFromRaw } from './template-library-metrics';
import { addTemplatePoiCount, templatePoiCountFromRaw } from './template-poi-count';

type Page<T> = Readonly<{
  items: readonly T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}>;

type UsedAggregate = Readonly<{
  lastUsedAt: Date | string;
  templateId: string;
  timesUsedByCurrentUser: string | number;
}>;

@Injectable()
export class FlightPlanTemplateLibraryService {
  public constructor(private readonly dataSource: DataSource) {}

  public async save(
    principal: AuthenticatedPrincipal,
    templateId: string,
  ): Promise<Readonly<{ saved: true }>> {
    await this.dataSource.transaction(async (manager) => {
      const template = await manager
        .getRepository(FlightPlanTemplate)
        .createQueryBuilder('template')
        .where('template.id = :templateId', { templateId })
        .andWhere('template.deleted_at IS NULL')
        .setLock('pessimistic_write')
        .getOne();
      if (template === null) throw new FlightPlanTemplateNotFoundException();
      if (
        template.ownerId === principal.userId ||
        template.status !== FlightPlanTemplateStatus.PUBLISHED
      ) {
        throw new FlightPlanTemplateSaveNotAllowedException();
      }
      await manager.query(
        `INSERT INTO \`saved_flight_plan_templates\` (\`user_id\`, \`template_id\`)
         VALUES (?, ?)
         ON DUPLICATE KEY UPDATE \`id\` = \`id\``,
        [principal.userId, template.id],
      );
    });
    return { saved: true };
  }

  public async unsave(
    principal: AuthenticatedPrincipal,
    templateId: string,
  ): Promise<Readonly<{ saved: false }>> {
    await this.dataSource.getRepository(SavedFlightPlanTemplate).delete({
      templateId,
      userId: principal.userId,
    });
    return { saved: false };
  }

  public async listSaved(
    principal: AuthenticatedPrincipal,
    filter: ListFlightPlanTemplatesDto,
  ): Promise<Page<SavedFlightPlanTemplateListItemResponse>> {
    const query = this.dataSource
      .getRepository(FlightPlanTemplate)
      .createQueryBuilder('template')
      .innerJoin(
        SavedFlightPlanTemplate,
        'saved',
        'saved.template_id = template.id AND saved.user_id = :savedUserId',
        { savedUserId: principal.userId },
      )
      .leftJoinAndSelect('template.owner', 'owner')
      .innerJoinAndSelect('template.currentVersion', 'version')
      .select(['template', 'owner.id', 'owner.displayName', 'version'])
      .addSelect('saved.created_at', 'savedAt')
      .where('template.deleted_at IS NULL')
      .andWhere('template.status = :published', {
        published: FlightPlanTemplateStatus.PUBLISHED,
      });
    addTemplateLibraryMetrics(query, principal.userId);
    addTemplatePoiCount(query);
    if (filter.search !== undefined) {
      query.andWhere('LOCATE(:search, template.name) > 0', { search: filter.search });
    }
    const total = await query.clone().getCount();
    const page = await query
      .orderBy('savedAt', 'DESC')
      .addOrderBy('template.id', 'DESC')
      .skip((filter.page - 1) * filter.pageSize)
      .take(filter.pageSize)
      .getRawAndEntities();
    return {
      items: page.entities.flatMap((template, index) => {
        if (template.currentVersion === null) return [];
        const raw = page.raw[index] as Readonly<Record<string, unknown>> | undefined;
        const metrics = templateMetricsFromRaw(raw);
        const savedAt = raw?.savedAt;
        return [
          {
            ...toFlightPlanTemplateListItemResponse(
              template,
              template.currentVersion,
              template.currentVersion.waypointCount,
              false,
              template.owner?.displayName,
              metrics.useCount,
              metrics.saveCount,
              true,
              metrics.usedByCurrentUser,
              templatePoiCountFromRaw(raw),
              metrics.confirmedFlightCount,
              metrics.averageRating,
              metrics.ratingCount,
              metrics.reviewCount,
            ),
            savedAt: savedAt instanceof Date ? savedAt : new Date(String(savedAt)),
          },
        ];
      }),
      page: filter.page,
      pageSize: filter.pageSize,
      total,
      totalPages: Math.ceil(total / filter.pageSize),
    };
  }

  public async listUsed(
    principal: AuthenticatedPrincipal,
    filter: ListFlightPlanTemplatesDto,
  ): Promise<Page<UsedFlightPlanTemplateListItemResponse>> {
    const aggregateQuery = this.dataSource
      .getRepository(FlightPlan)
      .createQueryBuilder('plan')
      .select('plan.source_template_id', 'templateId')
      .addSelect('COUNT(*)', 'timesUsedByCurrentUser')
      .addSelect('MAX(plan.created_at)', 'lastUsedAt')
      .where('plan.owner_id = :ownerId', { ownerId: principal.userId })
      .andWhere('plan.source_template_id IS NOT NULL')
      .groupBy('plan.source_template_id');
    const totalQuery = this.dataSource
      .getRepository(FlightPlan)
      .createQueryBuilder('plan')
      .select('COUNT(DISTINCT plan.source_template_id)', 'total')
      .where('plan.owner_id = :ownerId', { ownerId: principal.userId })
      .andWhere('plan.source_template_id IS NOT NULL');
    this.applyUsedSearch(aggregateQuery, principal.userId, filter.search);
    this.applyUsedSearch(totalQuery, principal.userId, filter.search);
    const totalRow = await totalQuery.getRawOne<Readonly<{ total: string | number }>>();
    const aggregates = await aggregateQuery
      .orderBy('lastUsedAt', 'DESC')
      .addOrderBy('templateId', 'DESC')
      .skip((filter.page - 1) * filter.pageSize)
      .take(filter.pageSize)
      .getRawMany<UsedAggregate>();
    const templateIds = aggregates.map((item) => String(item.templateId));
    if (templateIds.length === 0) {
      return {
        items: [],
        page: filter.page,
        pageSize: filter.pageSize,
        total: Number(totalRow?.total ?? 0),
        totalPages: Math.ceil(Number(totalRow?.total ?? 0) / filter.pageSize),
      };
    }
    const [templatesPage, latestPlanRows] = await Promise.all([
      this.loadTemplatesWithMetrics(principal.userId, templateIds),
      this.loadLatestUsedPlans(principal.userId, templateIds),
    ]);
    const latestPlans = new Map<string, FlightPlan>();
    for (const plan of latestPlanRows) {
      if (plan.sourceTemplateId !== null && !latestPlans.has(plan.sourceTemplateId)) {
        latestPlans.set(plan.sourceTemplateId, plan);
      }
    }
    const sourceVersionIds = [...latestPlans.values()].flatMap((plan) =>
      plan.sourceTemplateVersionId === null ? [] : [plan.sourceTemplateVersionId],
    );
    const sourceVersions =
      sourceVersionIds.length === 0
        ? []
        : await this.dataSource
            .getRepository(FlightPlanTemplateVersion)
            .findBy({ id: In(sourceVersionIds) });
    const versionNumbers = new Map(
      sourceVersions.map((version) => [version.id, version.versionNumber]),
    );
    const templates = new Map(
      templatesPage.entities.map((template, index) => [
        template.id,
        {
          metrics: templateMetricsFromRaw(
            templatesPage.raw[index] as Readonly<Record<string, unknown>> | undefined,
          ),
          poiCount: templatePoiCountFromRaw(
            templatesPage.raw[index] as Readonly<Record<string, unknown>> | undefined,
          ),
          template,
        },
      ]),
    );
    const items = aggregates.flatMap((aggregate) => {
      const templateId = String(aggregate.templateId);
      const entry = templates.get(templateId);
      const plan = latestPlans.get(templateId);
      if (plan === undefined) return [];
      const template = entry?.template;
      const isOwner = template?.ownerId === principal.userId;
      const available =
        entry !== undefined &&
        template !== undefined &&
        template.deletedAt === null &&
        ((isOwner &&
          (template.status === FlightPlanTemplateStatus.DRAFT ||
            template.status === FlightPlanTemplateStatus.PUBLISHED)) ||
          template.status === FlightPlanTemplateStatus.PUBLISHED) &&
        template.currentVersion !== null;
      return [
        {
          currentAvailability: available ? ('AVAILABLE' as const) : ('UNAVAILABLE' as const),
          lastUsedAt:
            aggregate.lastUsedAt instanceof Date
              ? aggregate.lastUsedAt
              : new Date(aggregate.lastUsedAt),
          lastUsedVersionNumber:
            plan.sourceTemplateVersionId === null
              ? null
              : (versionNumbers.get(plan.sourceTemplateVersionId) ?? null),
          relatedFlightPlan: {
            archived: plan.archivedAt !== null,
            id: plan.id,
            name: plan.name,
          },
          template:
            available && entry !== undefined && template?.currentVersion !== null
              ? toFlightPlanTemplateListItemResponse(
                  template,
                  template.currentVersion,
                  template.currentVersion.waypointCount,
                  isOwner,
                  template.owner?.displayName,
                  entry.metrics.useCount,
                  entry.metrics.saveCount,
                  entry.metrics.savedByCurrentUser,
                  true,
                  entry.poiCount,
                  entry.metrics.confirmedFlightCount,
                  entry.metrics.averageRating,
                  entry.metrics.ratingCount,
                  entry.metrics.reviewCount,
                )
              : null,
          templateId,
          timesUsedByCurrentUser: Number(aggregate.timesUsedByCurrentUser),
        },
      ];
    });
    const total = Number(totalRow?.total ?? 0);
    return {
      items,
      page: filter.page,
      pageSize: filter.pageSize,
      total,
      totalPages: Math.ceil(total / filter.pageSize),
    };
  }

  private loadTemplatesWithMetrics(userId: string, templateIds: readonly string[]) {
    const query = this.dataSource
      .getRepository(FlightPlanTemplate)
      .createQueryBuilder('template')
      .leftJoinAndSelect('template.owner', 'owner')
      .leftJoinAndSelect('template.currentVersion', 'version')
      .select(['template', 'owner.id', 'owner.displayName', 'version'])
      .where('template.id IN (:...templateIds)', { templateIds });
    addTemplateLibraryMetrics(query, userId);
    addTemplatePoiCount(query);
    return query.getRawAndEntities();
  }

  private loadLatestUsedPlans(
    userId: string,
    templateIds: readonly string[],
  ): Promise<FlightPlan[]> {
    return this.dataSource
      .getRepository(FlightPlan)
      .createQueryBuilder('plan')
      .where('plan.owner_id = :userId', { userId })
      .andWhere('plan.source_template_id IN (:...templateIds)', { templateIds })
      .andWhere(
        `NOT EXISTS (
          SELECT 1 FROM flight_plans newer
           WHERE newer.owner_id = plan.owner_id
             AND newer.source_template_id = plan.source_template_id
             AND (
               newer.created_at > plan.created_at
               OR (newer.created_at = plan.created_at AND newer.id > plan.id)
             )
        )`,
      )
      .getMany();
  }

  private applyUsedSearch(
    query: SelectQueryBuilder<FlightPlan>,
    userId: string,
    search?: string,
  ): void {
    if (search === undefined) return;
    query
      .leftJoin(FlightPlanTemplate, 'usedTemplate', 'usedTemplate.id = plan.source_template_id')
      .andWhere(
        `(LOCATE(:usedSearch, plan.name) > 0 OR (
          usedTemplate.deleted_at IS NULL
          AND (usedTemplate.owner_id = :usedOwnerId OR usedTemplate.status = :usedPublished)
          AND LOCATE(:usedSearch, usedTemplate.name) > 0
        ))`,
        {
          usedOwnerId: userId,
          usedPublished: FlightPlanTemplateStatus.PUBLISHED,
          usedSearch: search,
        },
      );
  }
}
