import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';

import { FlightPlanTemplateReviewService } from '@api/modules/flight-plan-templates/flight-plan-template-review.service';
import {
  FlightPlanTemplateReviewModerationStatus,
  FlightPlanTemplateStatus,
} from '@api/modules/flight-plan-templates/entities/flight-plan-template.enums';
import { FlightPlanTemplateRating } from '@api/modules/flight-plan-templates/entities/flight-plan-template-rating.entity';
import { FlightPlanTemplateReview } from '@api/modules/flight-plan-templates/entities/flight-plan-template-review.entity';
import { FlightPlanTemplate } from '@api/modules/flight-plan-templates/entities/flight-plan-template.entity';
import { UserRole } from '@api/modules/users/entities/user.enums';

const principal = { role: UserRole.USER, sessionId: 'session-2', userId: 'user-2' } as const;

function listHarness(status = FlightPlanTemplateStatus.PUBLISHED) {
  const getCount = vi.fn().mockResolvedValue(2);
  const getRawMany = vi.fn().mockResolvedValue([
    {
      body: '<img src=x onerror=alert(1)>\nLộ trình dễ theo dõi.',
      createdAt: '2026-08-12T00:00:00.000Z',
      displayName: '  Nguyễn B  ',
      hasConfirmedUsage: '1',
      id: 'review-2',
      reviewerDeletedAt: null,
      score: '5',
      updatedAt: '2026-08-13T00:00:00.000Z',
      versionNumber: '2',
    },
    {
      body: 'Mô tả rõ.',
      createdAt: '2026-08-10T00:00:00.000Z',
      displayName: 'Deleted name',
      hasConfirmedUsage: '0',
      id: 'review-1',
      reviewerDeletedAt: '2026-08-11T00:00:00.000Z',
      score: '4',
      updatedAt: '2026-08-10T00:00:00.000Z',
      versionNumber: '1',
    },
  ]);
  const query = {
    addOrderBy: vi.fn().mockReturnThis(),
    addSelect: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    clone: vi.fn(() => ({ getCount })),
    getRawMany,
    innerJoin: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    setParameter: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
  };
  const dataSource = {
    getRepository: vi.fn((entity: unknown) => {
      if (entity === FlightPlanTemplate)
        return { findOne: vi.fn().mockResolvedValue({ id: 'template-1', status }) };
      if (entity === FlightPlanTemplateReview) return { createQueryBuilder: vi.fn(() => query) };
      throw new Error('Unexpected repository');
    }),
  } as unknown as DataSource;
  return { getCount, getRawMany, query, service: new FlightPlanTemplateReviewService(dataSource) };
}

describe('FlightPlanTemplateReviewService', () => {
  it('returns a bounded public-safe page with exact-version confirmed metadata in one query', async () => {
    const { query, service } = listHarness();
    const result = await service.list('template-1', { page: 2, pageSize: 2, sort: 'NEWEST' });

    expect(result).toEqual({
      items: [
        {
          body: '<img src=x onerror=alert(1)>\nLộ trình dễ theo dõi.',
          createdAt: new Date('2026-08-12T00:00:00.000Z'),
          hasConfirmedUsage: true,
          id: 'review-2',
          reviewer: { displayName: 'Nguyễn B' },
          score: 5,
          updatedAt: new Date('2026-08-13T00:00:00.000Z'),
          version: { versionNumber: 2 },
        },
        expect.objectContaining({
          hasConfirmedUsage: false,
          reviewer: { displayName: 'Người dùng SkyRoute' },
        }),
      ],
      page: 2,
      pageSize: 2,
      total: 2,
      totalPages: 1,
    });
    expect(query.skip).toHaveBeenCalledWith(2);
    expect(query.take).toHaveBeenCalledWith(2);
    expect(query.orderBy).toHaveBeenCalledWith('review.created_at', 'DESC');
    const addSelectCalls = query.addSelect.mock.calls as unknown as readonly (readonly [
      string,
      string,
    ])[];
    const confirmedSelection = addSelectCalls.find(
      ([, alias]) => alias === 'hasConfirmedUsage',
    )?.[0];
    expect(confirmedSelection).toContain('confirmedPlan.owner_id = rating.user_id');
    expect(confirmedSelection).toContain(
      'confirmedPlan.source_template_version_id = rating.template_version_id',
    );
    expect(JSON.stringify(result)).not.toMatch(
      /email|userId|ratingId|flightPlan|flightLog|telemetry/i,
    );
  });

  it('keeps reviews private when the template is not published', async () => {
    const { service } = listHarness(FlightPlanTemplateStatus.DRAFT);
    await expect(
      service.list('template-1', { page: 1, pageSize: 10, sort: 'OLDEST' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('upserts, preserves, and removes only the textual extension of a rating', async () => {
    const existing: FlightPlanTemplateReview = {
      body: 'Cũ',
      createdAt: new Date('2026-08-10T00:00:00.000Z'),
      id: 'review-1',
      moderatedAt: null,
      moderatedByUserId: null,
      moderationReason: null,
      moderationRevision: 0,
      moderationStatus: FlightPlanTemplateReviewModerationStatus.VISIBLE,
      ratingId: 'rating-1',
      updatedAt: new Date('2026-08-10T00:00:00.000Z'),
    };
    const findOneBy = vi.fn().mockResolvedValue(existing);
    const save = vi.fn((review: FlightPlanTemplateReview) =>
      Promise.resolve({ ...review, updatedAt: new Date('2026-08-11T00:00:00.000Z') }),
    );
    const remove = vi.fn().mockResolvedValue({ affected: 1 });
    const manager = {
      getRepository: vi.fn(() => ({
        create: vi.fn(),
        delete: remove,
        findOneBy,
        save,
      })),
    } as unknown as EntityManager;
    const service = new FlightPlanTemplateReviewService({} as DataSource);
    const rating = { id: 'rating-1' } as FlightPlanTemplateRating;

    await expect(service.sync(manager, rating, undefined)).resolves.toMatchObject({ body: 'Cũ' });
    await expect(service.sync(manager, rating, 'Mới')).resolves.toMatchObject({ body: 'Mới' });
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ body: 'Mới', ratingId: 'rating-1' }),
    );
    await expect(service.sync(manager, rating, null)).resolves.toBeNull();
    expect(remove).toHaveBeenCalledWith({ id: 'review-1' });
  });

  it('deletes review text by current principal and template without accepting a review id', async () => {
    const deleteReview = vi.fn().mockResolvedValue({ affected: 1 });
    const review = {
      id: 'review-2',
      moderationStatus: FlightPlanTemplateReviewModerationStatus.VISIBLE,
    };
    const manager = {
      getRepository: vi.fn((entity: unknown) =>
        entity === FlightPlanTemplateRating
          ? { findOneBy: vi.fn().mockResolvedValue({ id: 'rating-2' }) }
          : { delete: deleteReview, findOneBy: vi.fn().mockResolvedValue(review) },
      ),
    } as unknown as EntityManager;
    const dataSource = {
      transaction: (work: (value: EntityManager) => unknown) => work(manager),
    } as DataSource;
    await new FlightPlanTemplateReviewService(dataSource).remove(principal, 'template-1');
    expect(deleteReview).toHaveBeenCalledWith({ id: 'review-2' });
  });
});
