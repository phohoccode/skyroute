import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';

import { FlightPlanTemplateRatingService } from '@api/modules/flight-plan-templates/flight-plan-template-rating.service';
import {
  FlightPlanTemplateReviewModerationStatus,
  FlightPlanTemplateStatus,
} from '@api/modules/flight-plan-templates/entities/flight-plan-template.enums';
import { FlightPlanTemplateRating } from '@api/modules/flight-plan-templates/entities/flight-plan-template-rating.entity';
import { FlightPlanTemplateReview } from '@api/modules/flight-plan-templates/entities/flight-plan-template-review.entity';
import { FlightPlanTemplate } from '@api/modules/flight-plan-templates/entities/flight-plan-template.entity';
import { FlightPlanTemplateVersion } from '@api/modules/flight-plan-templates/entities/flight-plan-template-version.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { UserRole } from '@api/modules/users/entities/user.enums';

const principal = { role: UserRole.USER, sessionId: 'session-2', userId: 'user-2' } as const;

function chain<T extends object>(result: T): T {
  return result;
}

function harness({
  eligibleRows = [
    {
      hasConfirmedFlight: '0',
      lastUsedAt: '2026-08-10T00:00:00.000Z',
      versionId: 'version-1',
      versionNumber: '1',
    },
  ],
  existing = null as FlightPlanTemplateRating | null,
  ownerId = 'owner-1',
  review = null as FlightPlanTemplateReview | null,
  status = FlightPlanTemplateStatus.PUBLISHED,
} = {}) {
  const templateQuery = chain({
    andWhere: vi.fn().mockReturnThis(),
    getOne: vi.fn().mockResolvedValue({
      deletedAt: null,
      id: 'template-1',
      ownerId,
      status,
    }),
    setLock: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
  });
  const eligibilityQuery = chain({
    addGroupBy: vi.fn().mockReturnThis(),
    addOrderBy: vi.fn().mockReturnThis(),
    addSelect: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    getRawMany: vi.fn().mockResolvedValue(eligibleRows),
    groupBy: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
  });
  const summaryQuery = chain({
    addSelect: vi.fn().mockReturnThis(),
    getRawOne: vi.fn().mockResolvedValue({ averageRating: '4.0', ratingCount: '1' }),
    select: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
  });
  const findOneBy = vi.fn().mockResolvedValue(existing);
  const findReviewBy = vi.fn().mockResolvedValue(review);
  const save = vi.fn((rating: FlightPlanTemplateRating) =>
    Promise.resolve({
      ...rating,
      createdAt: existing?.createdAt ?? new Date('2026-08-11T00:00:00.000Z'),
      id: existing?.id ?? 'rating-1',
      updatedAt: new Date('2026-08-12T00:00:00.000Z'),
    }),
  );
  const remove = vi.fn().mockResolvedValue({ affected: 1 });
  const ratingRepository = {
    create: vi.fn((value: Partial<FlightPlanTemplateRating>) => value as FlightPlanTemplateRating),
    createQueryBuilder: vi.fn(() => summaryQuery),
    delete: remove,
    findOneBy,
    save,
  };
  const manager = {
    getRepository: vi.fn((entity: unknown) => {
      if (entity === FlightPlanTemplate) return { createQueryBuilder: () => templateQuery };
      if (entity === FlightPlan) return { createQueryBuilder: () => eligibilityQuery };
      if (entity === FlightPlanTemplateRating) return ratingRepository;
      if (entity === FlightPlanTemplateReview) return { findOneBy: findReviewBy };
      if (entity === FlightPlanTemplateVersion)
        return {
          findOneBy: vi.fn().mockResolvedValue({
            id: 'version-1',
            templateId: 'template-1',
            versionNumber: 1,
          }),
        };
      throw new Error('Unexpected repository');
    }),
  } as unknown as EntityManager;
  const dataSource = {
    getRepository: (entity: unknown) => manager.getRepository(entity as never),
    manager,
    transaction: (work: (transactionManager: EntityManager) => unknown) => work(manager),
  } as DataSource;
  const reviews = {
    loadMyReview: vi.fn().mockResolvedValue(null),
    sync: vi.fn().mockResolvedValue(null),
  };
  return {
    eligibilityQuery,
    findOneBy,
    findReviewBy,
    ratingRepository,
    remove,
    save,
    reviewSync: reviews.sync,
    service: new FlightPlanTemplateRatingService(dataSource, reviews as never),
    templateQuery,
  };
}

describe('FlightPlanTemplateRatingService', () => {
  it('creates one rating for the latest exact version used and returns derived context', async () => {
    const { eligibilityQuery, save, service, templateQuery } = harness({
      eligibleRows: [
        {
          hasConfirmedFlight: '1',
          lastUsedAt: '2026-08-12T00:00:00.000Z',
          versionId: 'version-2',
          versionNumber: '2',
        },
        {
          hasConfirmedFlight: '0',
          lastUsedAt: '2026-08-10T00:00:00.000Z',
          versionId: 'version-1',
          versionNumber: '1',
        },
      ],
    });

    const result = await service.put(principal, 'template-1', { score: 5 });

    expect(result).toMatchObject({
      averageRating: 4,
      myRating: { score: 5, templateVersionId: 'version-2', versionNumber: 2 },
      ratingCount: 1,
      ratingEligibility: { canRate: true, hasConfirmedFlight: true, hasUsedTemplate: true },
    });
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        score: 5,
        templateId: 'template-1',
        templateVersionId: 'version-2',
        userId: 'user-2',
      }),
    );
    expect(templateQuery.setLock).toHaveBeenCalledWith('pessimistic_write');
    expect(eligibilityQuery.innerJoin).toHaveBeenCalledWith(
      expect.any(Function),
      'version',
      expect.stringContaining('version.id = plan.source_template_version_id'),
    );
    expect(eligibilityQuery.leftJoin).toHaveBeenCalledWith(
      expect.any(Function),
      'confirmedLog',
      expect.stringContaining('confirmedLog.archived_at IS NULL'),
      { confirmedStatus: 'CONFIRMED' },
    );
  });

  it('updates score, exact version, and optional review body through one transaction', async () => {
    const { reviewSync, service } = harness();

    const result = await service.put(principal, 'template-1', {
      reviewBody: 'Lộ trình dễ theo dõi.',
      score: 5,
      templateVersionId: 'version-1',
    });

    expect(reviewSync).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: 'rating-1', score: 5, templateVersionId: 'version-1' }),
      'Lộ trình dễ theo dõi.',
    );
    expect(result).toMatchObject({ myReview: null, reviewCount: 0 });
  });

  it('updates the existing row without changing count semantics', async () => {
    const existing: FlightPlanTemplateRating = {
      createdAt: new Date('2026-08-01T00:00:00.000Z'),
      id: 'rating-existing',
      score: 2,
      templateId: 'template-1',
      templateVersionId: 'version-1',
      updatedAt: new Date('2026-08-01T00:00:00.000Z'),
      userId: 'user-2',
    };
    const { ratingRepository, save, service } = harness({ existing });

    const result = await service.put(principal, 'template-1', {
      score: 4,
      templateVersionId: 'version-1',
    });

    expect(ratingRepository.create).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledWith(existing);
    expect(result.myRating.score).toBe(4);
    expect(result.ratingCount).toBe(1);
  });

  it.each([
    { options: { ownerId: 'user-2' }, message: 'owners' },
    { options: { status: FlightPlanTemplateStatus.HIDDEN }, message: 'published' },
    { options: { eligibleRows: [] }, message: 'eligible' },
  ])('blocks owner, unavailable and never-used cases ($message)', async ({ options }) => {
    const { service } = harness(options);
    await expect(service.put(principal, 'template-1', { score: 4 })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('rejects a version id that is not in persisted user provenance', async () => {
    const { save, service } = harness();
    await expect(
      service.put(principal, 'template-1', { score: 4, templateVersionId: 'version-spoof' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(save).not.toHaveBeenCalled();
  });

  it('deletes an existing current-user rating once and remains idempotent', async () => {
    const existing = {
      id: 'rating-existing',
      templateId: 'template-1',
      userId: 'user-2',
    } as FlightPlanTemplateRating;
    const { findOneBy, remove, service, templateQuery } = harness({
      existing,
      status: FlightPlanTemplateStatus.ARCHIVED,
    });
    findOneBy.mockResolvedValueOnce(existing).mockResolvedValueOnce(null);

    await service.remove(principal, 'template-1');
    await service.remove(principal, 'template-1');

    expect(remove).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledWith({ id: 'rating-existing' });
    expect(templateQuery.getOne).not.toHaveBeenCalled();
  });

  it('preserves a removed review and its rating instead of allowing recreation bypass', async () => {
    const existing = {
      id: 'rating-existing',
      templateId: 'template-1',
      userId: 'user-2',
    } as FlightPlanTemplateRating;
    const { remove, service } = harness({
      existing,
      review: {
        moderationStatus: FlightPlanTemplateReviewModerationStatus.REMOVED,
      } as FlightPlanTemplateReview,
    });

    await expect(service.remove(principal, 'template-1')).rejects.toMatchObject({ status: 409 });
    expect(remove).not.toHaveBeenCalled();
  });
});
