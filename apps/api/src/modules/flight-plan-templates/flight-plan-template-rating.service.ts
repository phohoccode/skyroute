import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { FlightLogQualityStatus } from '@api/modules/flight-logs/entities/flight-log.enums';
import { FlightLog } from '@api/modules/flight-logs/entities/flight-log.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';

import type { PutFlightPlanTemplateRatingDto } from './dto/flight-plan-template.dto';
import type {
  FlightPlanTemplateDetailResponse,
  FlightPlanTemplateMyRatingResponse,
  FlightPlanTemplateRatingEligibilityResponse,
  FlightPlanTemplateRatingEligibleVersionResponse,
  FlightPlanTemplateRatingMutationResponse,
  FlightPlanTemplateResponse,
} from './dto/flight-plan-template.response';
import {
  FlightPlanTemplateReviewModerationStatus,
  FlightPlanTemplateStatus,
} from './entities/flight-plan-template.enums';
import { FlightPlanTemplateRating } from './entities/flight-plan-template-rating.entity';
import { FlightPlanTemplateReview } from './entities/flight-plan-template-review.entity';
import { FlightPlanTemplate } from './entities/flight-plan-template.entity';
import { FlightPlanTemplateVersion } from './entities/flight-plan-template-version.entity';
import {
  FlightPlanTemplateNotFoundException,
  FlightPlanTemplateRatingNotAllowedException,
  FlightPlanTemplateRatingVersionNotEligibleException,
  FlightPlanTemplateReviewRemovedException,
} from './flight-plan-template.exceptions';
import { loadTemplateRatingSummary } from './template-library-metrics';
import { FlightPlanTemplateReviewService } from './flight-plan-template-review.service';

type EligibleVersionRow = Readonly<{
  hasConfirmedFlight: string | number;
  lastUsedAt: Date | string;
  versionId: string | number;
  versionNumber: string | number;
}>;

@Injectable()
export class FlightPlanTemplateRatingService {
  public constructor(
    private readonly dataSource: DataSource,
    private readonly reviews: FlightPlanTemplateReviewService,
  ) {}

  public async enrichDetail(
    principal: AuthenticatedPrincipal,
    response: FlightPlanTemplateResponse,
  ): Promise<FlightPlanTemplateDetailResponse> {
    const context = await this.loadContext(
      this.dataSource.manager,
      principal.userId,
      response.id,
      response.isOwner,
      response.status,
    );
    return { ...response, ...context };
  }

  public put(
    principal: AuthenticatedPrincipal,
    templateId: string,
    input: PutFlightPlanTemplateRatingDto,
  ): Promise<FlightPlanTemplateRatingMutationResponse> {
    return this.dataSource.transaction(async (manager) => {
      const template = await this.loadTemplateForUpdate(manager, templateId);
      const isOwner = template.ownerId === principal.userId;
      if (isOwner) {
        throw new FlightPlanTemplateRatingNotAllowedException(
          'Template owners cannot rate their own template',
        );
      }
      if (template.status !== FlightPlanTemplateStatus.PUBLISHED) {
        throw new FlightPlanTemplateRatingNotAllowedException(
          'Only published templates can be rated',
        );
      }
      const eligibleVersions = await this.loadEligibleVersions(
        manager,
        principal.userId,
        template.id,
      );
      if (eligibleVersions.length === 0) {
        throw new FlightPlanTemplateRatingNotAllowedException();
      }
      const selectedVersion =
        input.templateVersionId === undefined
          ? eligibleVersions[0]
          : eligibleVersions.find((version) => version.versionId === input.templateVersionId);
      if (selectedVersion === undefined) {
        throw new FlightPlanTemplateRatingVersionNotEligibleException();
      }

      const ratings = manager.getRepository(FlightPlanTemplateRating);
      const existing = await ratings.findOneBy({ templateId, userId: principal.userId });
      const rating = existing ?? ratings.create({ templateId, userId: principal.userId });
      rating.score = input.score;
      rating.templateVersionId = selectedVersion.versionId;
      const saved = await ratings.save(rating);
      const myReview = await this.reviews.sync(manager, saved, input.reviewBody);
      const summary = await loadTemplateRatingSummary(manager, templateId);
      const eligibility = this.toEligibility(false, template.status, eligibleVersions);
      return {
        ...summary,
        myRating: this.toMyRating(saved, selectedVersion.versionNumber),
        myReview,
        ratingEligibility: eligibility,
      };
    });
  }

  public async remove(principal: AuthenticatedPrincipal, templateId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const rating = await manager.getRepository(FlightPlanTemplateRating).findOneBy({
        templateId,
        userId: principal.userId,
      });
      if (rating === null) return;
      const review = await manager.getRepository(FlightPlanTemplateReview).findOneBy({
        ratingId: rating.id,
      });
      if (review?.moderationStatus === FlightPlanTemplateReviewModerationStatus.REMOVED) {
        throw new FlightPlanTemplateReviewRemovedException();
      }
      await manager.getRepository(FlightPlanTemplateRating).delete({ id: rating.id });
    });
  }

  private async loadContext(
    manager: EntityManager,
    userId: string,
    templateId: string,
    isOwner: boolean,
    status: FlightPlanTemplateStatus,
  ): Promise<
    Pick<FlightPlanTemplateDetailResponse, 'myRating' | 'myReview' | 'ratingEligibility'>
  > {
    const [eligibleVersions, rating] = await Promise.all([
      isOwner ? Promise.resolve([]) : this.loadEligibleVersions(manager, userId, templateId),
      manager.getRepository(FlightPlanTemplateRating).findOneBy({ templateId, userId }),
    ]);
    const ratingVersion =
      rating === null
        ? null
        : await manager.getRepository(FlightPlanTemplateVersion).findOneBy({
            id: rating.templateVersionId,
            templateId,
          });
    const myReview = rating === null ? null : await this.reviews.loadMyReview(manager, rating.id);
    return {
      myRating:
        rating === null || ratingVersion === null
          ? null
          : this.toMyRating(rating, ratingVersion.versionNumber),
      myReview,
      ratingEligibility: this.toEligibility(isOwner, status, eligibleVersions),
    };
  }

  private async loadTemplateForUpdate(
    manager: EntityManager,
    templateId: string,
  ): Promise<FlightPlanTemplate> {
    const template = await manager
      .getRepository(FlightPlanTemplate)
      .createQueryBuilder('template')
      .where('template.id = :templateId', { templateId })
      .andWhere('template.deleted_at IS NULL')
      .setLock('pessimistic_write')
      .getOne();
    if (template === null) throw new FlightPlanTemplateNotFoundException();
    return template;
  }

  private async loadEligibleVersions(
    manager: EntityManager,
    userId: string,
    templateId: string,
  ): Promise<readonly FlightPlanTemplateRatingEligibleVersionResponse[]> {
    const rows = await manager
      .getRepository(FlightPlan)
      .createQueryBuilder('plan')
      .innerJoin(
        FlightPlanTemplateVersion,
        'version',
        'version.id = plan.source_template_version_id AND version.template_id = plan.source_template_id',
      )
      .leftJoin(
        FlightLog,
        'confirmedLog',
        `confirmedLog.flight_plan_id = plan.id
         AND confirmedLog.quality_status = :confirmedStatus
         AND confirmedLog.archived_at IS NULL`,
        { confirmedStatus: FlightLogQualityStatus.CONFIRMED },
      )
      .select('version.id', 'versionId')
      .addSelect('version.version_number', 'versionNumber')
      .addSelect('MAX(plan.created_at)', 'lastUsedAt')
      .addSelect('MAX(CASE WHEN confirmedLog.id IS NULL THEN 0 ELSE 1 END)', 'hasConfirmedFlight')
      .where('plan.owner_id = :userId', { userId })
      .andWhere('plan.source_template_id = :templateId', { templateId })
      .groupBy('version.id')
      .addGroupBy('version.version_number')
      .orderBy('lastUsedAt', 'DESC')
      .addOrderBy('version.id', 'DESC')
      .getRawMany<EligibleVersionRow>();
    return rows.map((row) => ({
      hasConfirmedFlight: Number(row.hasConfirmedFlight) > 0,
      lastUsedAt: row.lastUsedAt instanceof Date ? row.lastUsedAt : new Date(row.lastUsedAt),
      versionId: String(row.versionId),
      versionNumber: Number(row.versionNumber),
    }));
  }

  private toEligibility(
    isOwner: boolean,
    status: FlightPlanTemplateStatus,
    eligibleVersions: readonly FlightPlanTemplateRatingEligibleVersionResponse[],
  ): FlightPlanTemplateRatingEligibilityResponse {
    const hasUsedTemplate = eligibleVersions.length > 0;
    const canRate = !isOwner && status === FlightPlanTemplateStatus.PUBLISHED && hasUsedTemplate;
    return {
      canRate,
      eligibleVersions,
      hasConfirmedFlight: eligibleVersions.some((version) => version.hasConfirmedFlight),
      hasUsedTemplate,
      reason: canRate
        ? null
        : isOwner
          ? 'OWN_TEMPLATE'
          : status !== FlightPlanTemplateStatus.PUBLISHED
            ? 'TEMPLATE_NOT_AVAILABLE'
            : 'NOT_USED',
    };
  }

  private toMyRating(
    rating: FlightPlanTemplateRating,
    versionNumber: number,
  ): FlightPlanTemplateMyRatingResponse {
    return {
      createdAt: rating.createdAt,
      score: rating.score,
      templateVersionId: rating.templateVersionId,
      updatedAt: rating.updatedAt,
      versionNumber,
    };
  }
}
