import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { FlightLogQualityStatus } from '@api/modules/flight-logs/entities/flight-log.enums';

import type { ListFlightPlanTemplateReviewsDto } from './dto/flight-plan-template.dto';
import type {
  FlightPlanTemplateMyReviewResponse,
  FlightPlanTemplateReviewListResponse,
  FlightPlanTemplateReviewResponse,
} from './dto/flight-plan-template.response';
import {
  FlightPlanTemplateReviewModerationStatus,
  FlightPlanTemplateStatus,
} from './entities/flight-plan-template.enums';
import { FlightPlanTemplateRating } from './entities/flight-plan-template-rating.entity';
import { FlightPlanTemplateReview } from './entities/flight-plan-template-review.entity';
import { FlightPlanTemplate } from './entities/flight-plan-template.entity';
import {
  FlightPlanTemplateNotFoundException,
  FlightPlanTemplateReviewRemovedException,
} from './flight-plan-template.exceptions';

const fallbackReviewerDisplayName = 'Người dùng SkyRoute';

type PublicReviewRow = Readonly<{
  body: string;
  createdAt: Date | string;
  displayName: string | null;
  reviewerDeletedAt: Date | string | null;
  hasConfirmedUsage: string | number;
  id: string | number;
  score: string | number;
  updatedAt: Date | string;
  versionNumber: string | number;
}>;

@Injectable()
export class FlightPlanTemplateReviewService {
  public constructor(private readonly dataSource: DataSource) {}

  public async list(
    templateId: string,
    input: ListFlightPlanTemplateReviewsDto,
  ): Promise<FlightPlanTemplateReviewListResponse> {
    const template = await this.dataSource.getRepository(FlightPlanTemplate).findOne({
      select: { id: true, status: true },
      where: { id: templateId },
    });
    if (template === null || template.status !== FlightPlanTemplateStatus.PUBLISHED) {
      throw new FlightPlanTemplateNotFoundException();
    }

    const query = this.dataSource
      .getRepository(FlightPlanTemplateReview)
      .createQueryBuilder('review')
      .innerJoin(
        FlightPlanTemplateRating,
        'rating',
        'rating.id = review.rating_id AND rating.template_id = :templateId',
        { templateId },
      )
      .innerJoin('users', 'reviewer', 'reviewer.id = rating.user_id')
      .innerJoin(
        'flight_plan_template_versions',
        'ratedVersion',
        'ratedVersion.id = rating.template_version_id AND ratedVersion.template_id = rating.template_id',
      )
      .select('review.id', 'id')
      .addSelect('review.body', 'body')
      .addSelect('review.created_at', 'createdAt')
      .addSelect('review.updated_at', 'updatedAt')
      .addSelect('rating.score', 'score')
      .addSelect('reviewer.display_name', 'displayName')
      .addSelect('reviewer.deleted_at', 'reviewerDeletedAt')
      .addSelect('ratedVersion.version_number', 'versionNumber')
      .addSelect(
        `EXISTS (
          SELECT 1
          FROM flight_plans confirmedPlan
          INNER JOIN flight_logs confirmedLog
            ON confirmedLog.flight_plan_id = confirmedPlan.id
           AND confirmedLog.quality_status = :confirmedStatus
           AND confirmedLog.archived_at IS NULL
          WHERE confirmedPlan.owner_id = rating.user_id
            AND confirmedPlan.source_template_id = rating.template_id
            AND confirmedPlan.source_template_version_id = rating.template_version_id
        )`,
        'hasConfirmedUsage',
      )
      .setParameter('confirmedStatus', FlightLogQualityStatus.CONFIRMED);
    query.andWhere('review.moderation_status = :visibleReviewStatus', {
      visibleReviewStatus: FlightPlanTemplateReviewModerationStatus.VISIBLE,
    });

    const direction = input.sort === 'OLDEST' ? 'ASC' : 'DESC';
    const [total, rows] = await Promise.all([
      query.clone().getCount(),
      query
        .orderBy('review.created_at', direction)
        .addOrderBy('review.id', direction)
        .skip((input.page - 1) * input.pageSize)
        .take(input.pageSize)
        .getRawMany<PublicReviewRow>(),
    ]);
    return {
      items: rows.map((row) => this.toPublicReview(row)),
      page: input.page,
      pageSize: input.pageSize,
      total,
      totalPages: Math.ceil(total / input.pageSize),
    };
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
      if (review !== null) {
        await manager.getRepository(FlightPlanTemplateReview).delete({ id: review.id });
      }
    });
  }

  public async sync(
    manager: EntityManager,
    rating: FlightPlanTemplateRating,
    reviewBody: string | null | undefined,
  ): Promise<FlightPlanTemplateMyReviewResponse | null> {
    const reviews = manager.getRepository(FlightPlanTemplateReview);
    const existing = await reviews.findOneBy({ ratingId: rating.id });
    if (reviewBody === undefined) return existing === null ? null : this.toMyReview(existing);
    if (reviewBody === null) {
      if (existing !== null) await reviews.delete({ id: existing.id });
      return null;
    }
    if (existing?.moderationStatus === FlightPlanTemplateReviewModerationStatus.REMOVED) {
      throw new FlightPlanTemplateReviewRemovedException();
    }
    const review = existing ?? reviews.create({ ratingId: rating.id });
    review.body = reviewBody;
    return this.toMyReview(await reviews.save(review));
  }

  public async loadMyReview(
    manager: EntityManager,
    ratingId: string,
  ): Promise<FlightPlanTemplateMyReviewResponse | null> {
    const review = await manager.getRepository(FlightPlanTemplateReview).findOneBy({ ratingId });
    return review === null ? null : this.toMyReview(review);
  }

  private toMyReview(review: FlightPlanTemplateReview): FlightPlanTemplateMyReviewResponse {
    return {
      body: review.body,
      createdAt: review.createdAt,
      id: review.id,
      moderationStatus: review.moderationStatus,
      moderationReason: review.moderationReason,
      updatedAt: review.updatedAt,
    };
  }

  private toPublicReview(row: PublicReviewRow): FlightPlanTemplateReviewResponse {
    const displayName = row.reviewerDeletedAt === null ? row.displayName?.trim() : undefined;
    return {
      body: row.body,
      createdAt: row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt),
      hasConfirmedUsage: Number(row.hasConfirmedUsage) > 0,
      id: String(row.id),
      reviewer: {
        displayName:
          displayName === undefined || displayName.length === 0
            ? fallbackReviewerDisplayName
            : displayName,
      },
      score: Number(row.score),
      updatedAt: row.updatedAt instanceof Date ? row.updatedAt : new Date(row.updatedAt),
      version: { versionNumber: Number(row.versionNumber) },
    };
  }
}
