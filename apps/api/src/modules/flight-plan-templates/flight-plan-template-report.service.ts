import { Injectable } from '@nestjs/common';
import { DataSource, QueryFailedError, type Repository } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';

import type { ReportReviewDto, ReportTemplateDto } from './dto/flight-plan-template-moderation.dto';
import type { FlightPlanTemplateReportCreatedResponse } from './dto/flight-plan-template-moderation.response';
import {
  FlightPlanTemplateReportStatus,
  FlightPlanTemplateReportTargetType,
  FlightPlanTemplateReviewModerationStatus,
  FlightPlanTemplateStatus,
} from './entities/flight-plan-template.enums';
import { FlightPlanTemplateRating } from './entities/flight-plan-template-rating.entity';
import { FlightPlanTemplateReport } from './entities/flight-plan-template-report.entity';
import { FlightPlanTemplateReview } from './entities/flight-plan-template-review.entity';
import { FlightPlanTemplate } from './entities/flight-plan-template.entity';
import {
  FlightPlanTemplateReportAlreadyOpenException,
  FlightPlanTemplateReportNotAllowedException,
  FlightPlanTemplateReviewNotFoundException,
} from './flight-plan-template.exceptions';

function isDuplicate(error: unknown): boolean {
  const driverError =
    error instanceof QueryFailedError ? (error.driverError as unknown) : undefined;
  return (
    typeof driverError === 'object' &&
    driverError !== null &&
    'code' in driverError &&
    driverError.code === 'ER_DUP_ENTRY'
  );
}

@Injectable()
export class FlightPlanTemplateReportService {
  public constructor(private readonly dataSource: DataSource) {}

  public reportTemplate(
    principal: AuthenticatedPrincipal,
    templateId: string,
    input: ReportTemplateDto,
  ): Promise<FlightPlanTemplateReportCreatedResponse> {
    return this.dataSource.transaction(async (manager) => {
      const template = await manager.getRepository(FlightPlanTemplate).findOne({
        select: { id: true, ownerId: true, currentVersionId: true, status: true, updatedAt: true },
        where: { id: templateId },
      });
      if (
        template === null ||
        template.status !== FlightPlanTemplateStatus.PUBLISHED ||
        template.ownerId === principal.userId
      ) {
        throw new FlightPlanTemplateReportNotAllowedException();
      }
      const reports = manager.getRepository(FlightPlanTemplateReport);
      return this.createReport(
        reports,
        reports.create({
          details: input.details ?? null,
          reason: input.reason,
          reportedVersionId: template.currentVersionId,
          reporterUserId: principal.userId,
          reviewId: null,
          status: FlightPlanTemplateReportStatus.OPEN,
          targetId: template.id,
          targetType: FlightPlanTemplateReportTargetType.TEMPLATE,
          targetUpdatedAt: template.updatedAt,
          templateId: template.id,
        }),
      );
    });
  }

  public reportReview(
    principal: AuthenticatedPrincipal,
    templateId: string,
    reviewId: string,
    input: ReportReviewDto,
  ): Promise<FlightPlanTemplateReportCreatedResponse> {
    return this.dataSource.transaction(async (manager) => {
      const row = await manager
        .getRepository(FlightPlanTemplateReview)
        .createQueryBuilder('review')
        .innerJoin(FlightPlanTemplateRating, 'rating', 'rating.id = review.rating_id')
        .innerJoin(FlightPlanTemplate, 'template', 'template.id = rating.template_id')
        .select('review.id', 'id')
        .addSelect('review.updated_at', 'updatedAt')
        .addSelect('review.moderation_status', 'moderationStatus')
        .addSelect('rating.user_id', 'authorId')
        .addSelect('rating.template_version_id', 'versionId')
        .addSelect('template.status', 'templateStatus')
        .where('review.id = :reviewId', { reviewId })
        .andWhere('rating.template_id = :templateId', { templateId })
        .getRawOne<{
          authorId: string;
          id: string;
          moderationStatus: FlightPlanTemplateReviewModerationStatus;
          templateStatus: FlightPlanTemplateStatus;
          updatedAt: Date;
          versionId: string;
        }>();
      if (row === null || row === undefined) throw new FlightPlanTemplateReviewNotFoundException();
      if (
        row.authorId === principal.userId ||
        row.moderationStatus !== FlightPlanTemplateReviewModerationStatus.VISIBLE ||
        row.templateStatus !== FlightPlanTemplateStatus.PUBLISHED
      ) {
        throw new FlightPlanTemplateReportNotAllowedException();
      }
      const reports = manager.getRepository(FlightPlanTemplateReport);
      return this.createReport(
        reports,
        reports.create({
          details: input.details ?? null,
          reason: input.reason,
          reportedVersionId: row.versionId,
          reporterUserId: principal.userId,
          reviewId: String(row.id),
          status: FlightPlanTemplateReportStatus.OPEN,
          targetId: String(row.id),
          targetType: FlightPlanTemplateReportTargetType.REVIEW,
          targetUpdatedAt: new Date(row.updatedAt),
          templateId: null,
        }),
      );
    });
  }

  private async createReport(
    reports: Repository<FlightPlanTemplateReport>,
    report: FlightPlanTemplateReport,
  ): Promise<FlightPlanTemplateReportCreatedResponse> {
    try {
      const saved = await reports.save(report);
      return { createdAt: saved.createdAt, id: saved.id, status: saved.status };
    } catch (error) {
      if (isDuplicate(error)) throw new FlightPlanTemplateReportAlreadyOpenException();
      throw error;
    }
  }
}
