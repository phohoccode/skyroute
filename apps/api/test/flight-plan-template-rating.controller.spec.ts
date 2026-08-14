import { describe, expect, it, vi } from 'vitest';

import { FlightPlanTemplatesController } from '@api/modules/flight-plan-templates/flight-plan-templates.controller';
import { UserRole } from '@api/modules/users/entities/user.enums';

const principal = { role: UserRole.USER, sessionId: 'session-2', userId: 'user-2' } as const;

function controller() {
  const templates = { getById: vi.fn().mockResolvedValue({ id: 'template-1' }) };
  const mediaRead = { enrichDetail: vi.fn().mockResolvedValue({ id: 'template-1' }) };
  const ratings = {
    enrichDetail: vi.fn().mockResolvedValue({ id: 'template-1', myRating: null }),
    put: vi.fn().mockResolvedValue({ averageRating: 5, ratingCount: 1 }),
    remove: vi.fn().mockResolvedValue(undefined),
  };
  const reviews = {
    list: vi.fn().mockResolvedValue({ items: [], page: 1, pageSize: 10, total: 0, totalPages: 0 }),
    remove: vi.fn().mockResolvedValue(undefined),
  };
  return {
    instance: new FlightPlanTemplatesController(
      templates as never,
      {} as never,
      {} as never,
      {} as never,
      mediaRead as never,
      ratings as never,
      reviews as never,
      {} as never,
    ),
    mediaRead,
    ratings,
    reviews,
    templates,
  };
}

describe('FlightPlanTemplatesController rating contract', () => {
  it('derives rating ownership from the authenticated principal on PUT', async () => {
    const { instance, ratings } = controller();
    await instance.putRating(principal, 'template-1', { score: 5, templateVersionId: 'version-1' });
    expect(ratings.put).toHaveBeenCalledWith(principal, 'template-1', {
      score: 5,
      templateVersionId: 'version-1',
    });
  });

  it('deletes by current principal and template without accepting a rating id', async () => {
    const { instance, ratings } = controller();
    await instance.removeRating(principal, 'template-1');
    expect(ratings.remove).toHaveBeenCalledWith(principal, 'template-1');
  });

  it('lists public reviews and removes only the current principal review text', async () => {
    const { instance, reviews } = controller();
    await instance.listReviews('template-1', { page: 1, pageSize: 10, sort: 'NEWEST' });
    expect(reviews.list).toHaveBeenCalledWith('template-1', {
      page: 1,
      pageSize: 10,
      sort: 'NEWEST',
    });
    await instance.removeReview(principal, 'template-1');
    expect(reviews.remove).toHaveBeenCalledWith(principal, 'template-1');
  });

  it('composes media and authenticated rating context into the existing detail request', async () => {
    const { instance, mediaRead, ratings, templates } = controller();
    await instance.getById(principal, 'template-1');
    expect(templates.getById).toHaveBeenCalledWith(principal, 'template-1');
    expect(mediaRead.enrichDetail).toHaveBeenCalledWith({ id: 'template-1' });
    expect(ratings.enrichDetail).toHaveBeenCalledWith(principal, { id: 'template-1' });
  });
});
