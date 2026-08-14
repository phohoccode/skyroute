import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { AuditLogService } from '@api/modules/audit/audit-log.service';
import { AuditAction, AuditEntityType } from '@api/modules/audit/entities/audit-log.enums';
import { User } from '@api/modules/users/entities/user.entity';

import type {
  DismissReportDto,
  ListTemplateReportsDto,
  ModerationActionDto,
} from './dto/flight-plan-template-moderation.dto';
import type {
  AdminTemplateReportItemResponse,
  AdminTemplateReportListResponse,
} from './dto/flight-plan-template-moderation.response';
import {
  FlightPlanTemplateModerationAction,
  FlightPlanTemplateReportStatus,
  FlightPlanTemplateReportTargetType,
  FlightPlanTemplateReviewModerationStatus,
  FlightPlanTemplateStatus,
} from './entities/flight-plan-template.enums';
import { FlightPlanTemplateReport } from './entities/flight-plan-template-report.entity';
import { FlightPlanTemplateReview } from './entities/flight-plan-template-review.entity';
import { FlightPlanTemplate } from './entities/flight-plan-template.entity';
import {
  FlightPlanTemplateModerationConflictException,
  FlightPlanTemplateReportNotFoundException,
  FlightPlanTemplateReviewNotFoundException,
  FlightPlanTemplateStateConflictException,
} from './flight-plan-template.exceptions';

type GroupRow = Readonly<{
  id: string | number;
  openReportCount: string | number;
  targetId: string | number;
  targetType: FlightPlanTemplateReportTargetType;
}>;

type ReportRow = Readonly<{
  createdAt: Date | string;
  details: string | null;
  id: string | number;
  moderatorNote: string | null;
  openReportCount: string | number;
  reason: FlightPlanTemplateReport['reason'];
  reporterDisplayName: string;
  reporterUserId: string | number;
  resolutionAction: FlightPlanTemplateModerationAction | null;
  resolutionReason: string | null;
  resolvedAt: Date | string | null;
  reviewBody: string | null;
  reviewStatus: FlightPlanTemplateReviewModerationStatus | null;
  reviewUpdatedAt: Date | string | null;
  status: FlightPlanTemplateReportStatus;
  targetId: string | number;
  targetType: FlightPlanTemplateReportTargetType;
  targetUpdatedAt: Date | string;
  templateName: string | null;
  templateStatus: FlightPlanTemplateStatus | null;
  templateUpdatedAt: Date | string | null;
}>;

function sameInstant(actual: Date, expected: string): boolean {
  return actual.getTime() === new Date(expected).getTime();
}

function snapshotTemplate(template: FlightPlanTemplate) {
  return {
    id: template.id,
    moderationReason: template.moderationReason,
    moderationRevision: template.moderationRevision,
    status: template.status,
    updatedAt: template.updatedAt.toISOString(),
  };
}

function snapshotReview(review: FlightPlanTemplateReview) {
  return {
    id: review.id,
    moderationReason: review.moderationReason,
    moderationRevision: review.moderationRevision,
    moderationStatus: review.moderationStatus,
    updatedAt: review.updatedAt.toISOString(),
  };
}

@Injectable()
export class FlightPlanTemplateModerationService {
  public constructor(
    private readonly dataSource: DataSource,
    private readonly auditLogs: AuditLogService,
  ) {}

  public async list(input: ListTemplateReportsDto): Promise<AdminTemplateReportListResponse> {
    const base = this.dataSource
      .getRepository(FlightPlanTemplateReport)
      .createQueryBuilder('report');
    if (input.status !== undefined)
      base.andWhere('report.status = :status', { status: input.status });
    if (input.targetType !== undefined) {
      base.andWhere('report.target_type = :targetType', { targetType: input.targetType });
    }
    if (input.reason !== undefined)
      base.andWhere('report.reason = :reason', { reason: input.reason });

    const [countRow, groups] = await Promise.all([
      base
        .clone()
        .select("COUNT(DISTINCT CONCAT(report.target_type, ':', report.target_id))", 'total')
        .getRawOne<{ total: string | number }>(),
      base
        .clone()
        .select('MAX(report.id)', 'id')
        .addSelect('report.target_type', 'targetType')
        .addSelect('report.target_id', 'targetId')
        .addSelect("SUM(report.status = 'OPEN')", 'openReportCount')
        .groupBy('report.target_type')
        .addGroupBy('report.target_id')
        .orderBy('MAX(report.created_at)', 'DESC')
        .addOrderBy('report.target_id', 'DESC')
        .offset((input.page - 1) * input.pageSize)
        .limit(input.pageSize)
        .getRawMany<GroupRow>(),
    ]);
    const rows = await this.loadRows(groups);
    const total = Number(countRow?.total ?? 0);
    return {
      items: rows,
      page: input.page,
      pageSize: input.pageSize,
      total,
      totalPages: Math.ceil(total / input.pageSize),
    };
  }

  public async getById(id: string): Promise<AdminTemplateReportItemResponse> {
    const rows = await this.loadRows([
      {
        id,
        openReportCount: 0,
        targetId: 0,
        targetType: FlightPlanTemplateReportTargetType.TEMPLATE,
      },
    ]);
    const item = rows[0];
    if (item === undefined) throw new FlightPlanTemplateReportNotFoundException();
    return item;
  }

  public hideTemplate(principal: AuthenticatedPrincipal, id: string, input: ModerationActionDto) {
    return this.moderateTemplate(principal, id, input, 'hide');
  }

  public restoreTemplate(
    principal: AuthenticatedPrincipal,
    id: string,
    input: ModerationActionDto,
  ) {
    return this.moderateTemplate(principal, id, input, 'restore');
  }

  public hideReview(principal: AuthenticatedPrincipal, id: string, input: ModerationActionDto) {
    return this.moderateReview(principal, id, input, 'hide');
  }

  public restoreReview(principal: AuthenticatedPrincipal, id: string, input: ModerationActionDto) {
    return this.moderateReview(principal, id, input, 'restore');
  }

  public removeReview(principal: AuthenticatedPrincipal, id: string, input: ModerationActionDto) {
    return this.moderateReview(principal, id, input, 'remove');
  }

  public dismissReport(
    principal: AuthenticatedPrincipal,
    id: string,
    input: DismissReportDto,
  ): Promise<Readonly<{ id: string; status: FlightPlanTemplateReportStatus }>> {
    return this.auditLogs.executeRequiredWithAudit(principal, async (manager) => {
      const report = await manager
        .getRepository(FlightPlanTemplateReport)
        .createQueryBuilder('report')
        .where('report.id = :id', { id })
        .setLock('pessimistic_write')
        .getOne();
      if (report === null) throw new FlightPlanTemplateReportNotFoundException();
      if (report.status !== FlightPlanTemplateReportStatus.OPEN) {
        throw new FlightPlanTemplateStateConflictException('Only an open report can be dismissed');
      }
      const before = { id: report.id, status: report.status };
      report.status = FlightPlanTemplateReportStatus.DISMISSED;
      report.resolvedAt = new Date();
      report.resolvedByUserId = principal.userId;
      report.resolutionAction = FlightPlanTemplateModerationAction.REPORT_DISMISSED;
      report.resolutionReason = input.reason;
      report.moderatorNote = input.note ?? null;
      await manager.getRepository(FlightPlanTemplateReport).save(report);
      return {
        audit: {
          action: AuditAction.FLIGHT_PLAN_TEMPLATE_REPORT_DISMISSED,
          after: { id: report.id, status: report.status },
          before,
          changedFields: ['status'],
          entityId: report.id,
          entityType: AuditEntityType.FLIGHT_PLAN_TEMPLATE_REPORT,
          metadata: { reason: input.reason },
        },
        result: { id: report.id, status: report.status },
      };
    });
  }

  private moderateTemplate(
    principal: AuthenticatedPrincipal,
    id: string,
    input: ModerationActionDto,
    command: 'hide' | 'restore',
  ) {
    return this.auditLogs.executeRequiredWithAudit(principal, async (manager) => {
      const template = await manager
        .getRepository(FlightPlanTemplate)
        .createQueryBuilder('template')
        .where('template.id = :id', { id })
        .andWhere('template.deleted_at IS NULL')
        .setLock('pessimistic_write')
        .getOne();
      if (template === null) throw new FlightPlanTemplateReportNotFoundException();
      if (!sameInstant(template.updatedAt, input.expectedUpdatedAt)) {
        throw new FlightPlanTemplateModerationConflictException();
      }
      const before = snapshotTemplate(template);
      if (command === 'hide') {
        if (template.status !== FlightPlanTemplateStatus.PUBLISHED) {
          throw new FlightPlanTemplateStateConflictException(
            'Only a published template can be hidden',
          );
        }
        template.status = FlightPlanTemplateStatus.HIDDEN;
      } else {
        if (
          template.status !== FlightPlanTemplateStatus.HIDDEN ||
          template.currentVersionId === null
        ) {
          throw new FlightPlanTemplateStateConflictException(
            'This hidden template cannot be restored',
          );
        }
        template.status = FlightPlanTemplateStatus.PUBLISHED;
      }
      template.moderatedAt = new Date();
      template.moderatedByUserId = principal.userId;
      template.moderationReason = input.reason;
      template.moderationRevision += 1;
      const saved = await manager.getRepository(FlightPlanTemplate).save(template);
      const action =
        command === 'hide'
          ? FlightPlanTemplateModerationAction.TEMPLATE_HIDDEN
          : FlightPlanTemplateModerationAction.TEMPLATE_RESTORED;
      if (command === 'hide')
        await this.resolveOpenReports(
          manager,
          FlightPlanTemplateReportTargetType.TEMPLATE,
          id,
          principal.userId,
          action,
          input,
        );
      return {
        audit: {
          action:
            command === 'hide'
              ? AuditAction.FLIGHT_PLAN_TEMPLATE_HIDDEN
              : AuditAction.FLIGHT_PLAN_TEMPLATE_RESTORED,
          after: snapshotTemplate(saved),
          before,
          changedFields: ['status', 'moderationReason', 'moderationRevision'],
          entityId: saved.id,
          entityType: AuditEntityType.FLIGHT_PLAN_TEMPLATE,
          metadata: { reason: input.reason },
        },
        result: snapshotTemplate(saved),
      };
    });
  }

  private moderateReview(
    principal: AuthenticatedPrincipal,
    id: string,
    input: ModerationActionDto,
    command: 'hide' | 'remove' | 'restore',
  ) {
    return this.auditLogs.executeRequiredWithAudit(principal, async (manager) => {
      const review = await manager
        .getRepository(FlightPlanTemplateReview)
        .createQueryBuilder('review')
        .where('review.id = :id', { id })
        .setLock('pessimistic_write')
        .getOne();
      if (review === null) throw new FlightPlanTemplateReviewNotFoundException();
      if (!sameInstant(review.updatedAt, input.expectedUpdatedAt)) {
        throw new FlightPlanTemplateModerationConflictException();
      }
      const before = snapshotReview(review);
      const action =
        command === 'hide'
          ? FlightPlanTemplateModerationAction.REVIEW_HIDDEN
          : command === 'remove'
            ? FlightPlanTemplateModerationAction.REVIEW_REMOVED
            : FlightPlanTemplateModerationAction.REVIEW_RESTORED;
      if (command === 'hide') {
        if (review.moderationStatus !== FlightPlanTemplateReviewModerationStatus.VISIBLE)
          throw new FlightPlanTemplateStateConflictException();
        review.moderationStatus = FlightPlanTemplateReviewModerationStatus.HIDDEN;
      } else if (command === 'remove') {
        if (review.moderationStatus === FlightPlanTemplateReviewModerationStatus.REMOVED)
          throw new FlightPlanTemplateStateConflictException();
        review.moderationStatus = FlightPlanTemplateReviewModerationStatus.REMOVED;
      } else {
        if (review.moderationStatus === FlightPlanTemplateReviewModerationStatus.VISIBLE)
          throw new FlightPlanTemplateStateConflictException();
        review.moderationStatus = FlightPlanTemplateReviewModerationStatus.VISIBLE;
      }
      review.moderatedAt = new Date();
      review.moderatedByUserId = principal.userId;
      review.moderationReason = input.reason;
      review.moderationRevision += 1;
      const saved = await manager.getRepository(FlightPlanTemplateReview).save(review);
      if (command !== 'restore')
        await this.resolveOpenReports(
          manager,
          FlightPlanTemplateReportTargetType.REVIEW,
          id,
          principal.userId,
          action,
          input,
        );
      const auditAction =
        command === 'hide'
          ? AuditAction.FLIGHT_PLAN_TEMPLATE_REVIEW_HIDDEN
          : command === 'remove'
            ? AuditAction.FLIGHT_PLAN_TEMPLATE_REVIEW_REMOVED
            : AuditAction.FLIGHT_PLAN_TEMPLATE_REVIEW_RESTORED;
      return {
        audit: {
          action: auditAction,
          after: snapshotReview(saved),
          before,
          changedFields: ['moderationStatus', 'moderationReason', 'moderationRevision'],
          entityId: saved.id,
          entityType: AuditEntityType.FLIGHT_PLAN_TEMPLATE_REVIEW,
          metadata: { reason: input.reason },
        },
        result: snapshotReview(saved),
      };
    });
  }

  private async resolveOpenReports(
    manager: EntityManager,
    targetType: FlightPlanTemplateReportTargetType,
    targetId: string,
    resolverId: string,
    action: FlightPlanTemplateModerationAction,
    input: ModerationActionDto,
  ): Promise<void> {
    await manager
      .getRepository(FlightPlanTemplateReport)
      .createQueryBuilder()
      .update()
      .set({
        moderatorNote: input.note ?? null,
        resolutionAction: action,
        resolutionReason: input.reason,
        resolvedAt: new Date(),
        resolvedByUserId: resolverId,
        status: FlightPlanTemplateReportStatus.RESOLVED,
      })
      .where('target_type = :targetType', { targetType })
      .andWhere('target_id = :targetId', { targetId })
      .andWhere('status = :status', { status: FlightPlanTemplateReportStatus.OPEN })
      .execute();
  }

  private async loadRows(
    groups: readonly GroupRow[],
  ): Promise<readonly AdminTemplateReportItemResponse[]> {
    if (groups.length === 0) return [];
    const openCounts = new Map(
      groups.map((group) => [String(group.id), Number(group.openReportCount)]),
    );
    const rows = await this.dataSource
      .getRepository(FlightPlanTemplateReport)
      .createQueryBuilder('report')
      .innerJoin(User, 'reporter', 'reporter.id = report.reporter_user_id')
      .leftJoin(FlightPlanTemplate, 'template', 'template.id = report.template_id')
      .leftJoin(FlightPlanTemplateReview, 'review', 'review.id = report.review_id')
      .select('report.id', 'id')
      .addSelect('report.target_type', 'targetType')
      .addSelect('report.target_id', 'targetId')
      .addSelect('report.target_updated_at', 'targetUpdatedAt')
      .addSelect('report.reason', 'reason')
      .addSelect('report.details', 'details')
      .addSelect('report.status', 'status')
      .addSelect('report.created_at', 'createdAt')
      .addSelect('report.resolved_at', 'resolvedAt')
      .addSelect('report.resolution_action', 'resolutionAction')
      .addSelect('report.resolution_reason', 'resolutionReason')
      .addSelect('report.moderator_note', 'moderatorNote')
      .addSelect('reporter.id', 'reporterUserId')
      .addSelect('reporter.display_name', 'reporterDisplayName')
      .addSelect('template.name', 'templateName')
      .addSelect('template.status', 'templateStatus')
      .addSelect('template.updated_at', 'templateUpdatedAt')
      .addSelect('review.body', 'reviewBody')
      .addSelect('review.moderation_status', 'reviewStatus')
      .addSelect('review.updated_at', 'reviewUpdatedAt')
      .where('report.id IN (:...ids)', { ids: groups.map((group) => String(group.id)) })
      .getRawMany<ReportRow>();
    const rowById = new Map(rows.map((row) => [String(row.id), row]));
    return groups.flatMap((group) => {
      const row = rowById.get(String(group.id));
      if (row === undefined) return [];
      const targetCurrentUpdatedAt =
        row.targetType === FlightPlanTemplateReportTargetType.TEMPLATE
          ? row.templateUpdatedAt
          : row.reviewUpdatedAt;
      const targetAvailable = targetCurrentUpdatedAt !== null;
      return [
        {
          createdAt: new Date(row.createdAt),
          details: row.details,
          id: String(row.id),
          moderatorNote: row.moderatorNote,
          openReportCount: openCounts.get(String(row.id)) ?? 0,
          reason: row.reason,
          reporter: { displayName: row.reporterDisplayName, id: String(row.reporterUserId) },
          resolutionAction: row.resolutionAction,
          resolutionReason: row.resolutionReason,
          resolvedAt: row.resolvedAt === null ? null : new Date(row.resolvedAt),
          status: row.status,
          targetAvailable,
          targetChanged:
            targetCurrentUpdatedAt === null ||
            new Date(targetCurrentUpdatedAt).getTime() !== new Date(row.targetUpdatedAt).getTime(),
          targetUpdatedAt:
            targetCurrentUpdatedAt === null ? null : new Date(targetCurrentUpdatedAt),
          targetId: String(row.targetId),
          targetName:
            row.targetType === FlightPlanTemplateReportTargetType.TEMPLATE
              ? row.templateName
              : row.reviewBody,
          targetStatus:
            row.targetType === FlightPlanTemplateReportTargetType.TEMPLATE
              ? row.templateStatus
              : row.reviewStatus,
          targetType: row.targetType,
        },
      ];
    });
  }
}
