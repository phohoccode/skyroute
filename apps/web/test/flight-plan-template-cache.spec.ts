import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flightPlanTemplateQueryKeys } from '@web/features/flight-plan-templates/api/flight-plan-template-api';
import {
  invalidateTemplateConfirmedFlightMetrics,
  invalidateTemplateSave,
  invalidateTemplateUse,
  invalidateTemplateVersionDraft,
  invalidateTemplateVersionPublished,
  invalidateTemplateWaypointPoi,
  invalidateTemplateMediaDetail,
  invalidateTemplateMediaPresentation,
  invalidateTemplateRating,
  invalidateTemplateReview,
  mergeTemplateDetailResponse,
} from '@web/features/flight-plan-templates/cache/flight-plan-template-cache';
import type {
  FlightPlanTemplate,
  FlightPlanTemplateResponse,
} from '@web/features/flight-plan-templates/types';

const mutationResponse: FlightPlanTemplateResponse = {
  averageRating: 4,
  author: { displayName: 'Chủ mẫu' },
  category: 'SCENIC',
  confirmedFlightCount: 1,
  cover: null,
  createdAt: '2026-08-01T00:00:00.000Z',
  description: null,
  gallery: [],
  id: 'template-1',
  isOwner: true,
  location: null,
  moderation: null,
  name: 'Mẫu đã lưu trữ',
  poiCount: 0,
  publishedAt: null,
  ratingCount: 2,
  reservePercent: '20.00',
  reviewCount: 1,
  routeSummary: {
    bounds: { east: 106.1, north: 10.1, south: 10, west: 106 },
    centroid: { latitude: 10.05, longitude: 106.05 },
    distanceMeters: '1000.000',
    durationSeconds: '300.000',
  },
  saveCount: 3,
  savedByCurrentUser: false,
  status: 'ARCHIVED',
  updatedAt: '2026-08-14T00:00:00.000Z',
  useCount: 4,
  usedByCurrentUser: false,
  versionId: 'version-1',
  versionNumber: 1,
  waypointCount: 0,
  waypoints: [],
};

const authenticatedDetail: FlightPlanTemplate = {
  ...mutationResponse,
  myRating: null,
  myReview: null,
  ratingEligibility: {
    canRate: false,
    eligibleVersions: [],
    hasConfirmedFlight: false,
    hasUsedTemplate: false,
    reason: 'OWN_TEMPLATE',
  },
  status: 'DRAFT',
};

describe('flight plan template cache invalidation', () => {
  let queryClient: QueryClient;
  let invalidate: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    queryClient = new QueryClient();
    invalidate = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined);
  });

  function invalidatedKeys(): readonly unknown[] {
    return (
      invalidate.mock.calls as unknown as readonly (readonly [Readonly<{ queryKey?: unknown }>])[]
    ).map(([filters]) => filters.queryKey);
  }

  it('invalidates only save-dependent public, saved, and detail data', async () => {
    await invalidateTemplateSave(queryClient, 'template-1');

    expect(invalidatedKeys()).toEqual([
      flightPlanTemplateQueryKeys.publicAll,
      flightPlanTemplateQueryKeys.savedAll,
      flightPlanTemplateQueryKeys.detail('template-1'),
    ]);
    expect(invalidatedKeys()).not.toContainEqual(flightPlanTemplateQueryKeys.all);
  });

  it('refreshes every metric-bearing list and detail after a persisted use', async () => {
    await invalidateTemplateUse(queryClient, 'template-1');

    expect(invalidatedKeys()).toEqual([
      flightPlanTemplateQueryKeys.publicAll,
      flightPlanTemplateQueryKeys.mineAll,
      flightPlanTemplateQueryKeys.savedAll,
      flightPlanTemplateQueryKeys.usedAll,
      flightPlanTemplateQueryKeys.detail('template-1'),
    ]);
  });

  it('refreshes list, detail, and version metrics after flight-log quality changes', async () => {
    await invalidateTemplateConfirmedFlightMetrics(queryClient);

    expect(invalidatedKeys()).toEqual([
      flightPlanTemplateQueryKeys.publicAll,
      flightPlanTemplateQueryKeys.mineAll,
      flightPlanTemplateQueryKeys.savedAll,
      flightPlanTemplateQueryKeys.usedAll,
      flightPlanTemplateQueryKeys.details,
      flightPlanTemplateQueryKeys.versionsAll,
      flightPlanTemplateQueryKeys.reviewsAll,
    ]);
  });

  it('keeps pending-version invalidation local and expands only after publish', async () => {
    await invalidateTemplateVersionDraft(queryClient, 'template-1');
    expect(invalidatedKeys()).toEqual([flightPlanTemplateQueryKeys.versions('template-1')]);

    invalidate.mockClear();
    await invalidateTemplateVersionPublished(queryClient, 'template-1');
    expect(invalidatedKeys()).toEqual([
      flightPlanTemplateQueryKeys.publicAll,
      flightPlanTemplateQueryKeys.mineAll,
      flightPlanTemplateQueryKeys.savedAll,
      flightPlanTemplateQueryKeys.usedAll,
      flightPlanTemplateQueryKeys.detail('template-1'),
      flightPlanTemplateQueryKeys.versions('template-1'),
    ]);
  });

  it('keeps pending POI edits inside the version namespace', async () => {
    await invalidateTemplateWaypointPoi(queryClient, 'template-1', 'version-2');

    expect(invalidatedKeys()).toEqual([
      flightPlanTemplateQueryKeys.version('template-1', 'version-2'),
      flightPlanTemplateQueryKeys.versions('template-1'),
    ]);
    expect(invalidatedKeys()).not.toContainEqual(flightPlanTemplateQueryKeys.all);
  });

  it('keeps gallery metadata local and expands cover changes without touching used provenance', async () => {
    await invalidateTemplateMediaDetail(queryClient, 'template-1');
    expect(invalidatedKeys()).toEqual([
      flightPlanTemplateQueryKeys.mineAll,
      flightPlanTemplateQueryKeys.detail('template-1'),
    ]);

    invalidate.mockClear();
    await invalidateTemplateMediaPresentation(queryClient, 'template-1');
    expect(invalidatedKeys()).toEqual([
      flightPlanTemplateQueryKeys.publicAll,
      flightPlanTemplateQueryKeys.mineAll,
      flightPlanTemplateQueryKeys.savedAll,
      flightPlanTemplateQueryKeys.detail('template-1'),
    ]);
    expect(invalidatedKeys()).not.toContainEqual(flightPlanTemplateQueryKeys.usedAll);
  });

  it('invalidates every rating-bearing list and the authenticated detail only', async () => {
    await invalidateTemplateRating(queryClient, 'template-1');
    expect(invalidatedKeys()).toEqual([
      flightPlanTemplateQueryKeys.publicAll,
      flightPlanTemplateQueryKeys.mineAll,
      flightPlanTemplateQueryKeys.savedAll,
      flightPlanTemplateQueryKeys.usedAll,
      flightPlanTemplateQueryKeys.detail('template-1'),
      flightPlanTemplateQueryKeys.reviewsAll,
    ]);
    expect(invalidatedKeys()).not.toContainEqual(['flight-plans']);
    expect(invalidatedKeys()).not.toContainEqual(['analyses']);
  });

  it('refreshes review aggregates, authenticated detail and public review pages', async () => {
    await invalidateTemplateReview(queryClient, 'template-1');
    expect(invalidatedKeys()).toEqual([
      flightPlanTemplateQueryKeys.publicAll,
      flightPlanTemplateQueryKeys.mineAll,
      flightPlanTemplateQueryKeys.savedAll,
      flightPlanTemplateQueryKeys.usedAll,
      flightPlanTemplateQueryKeys.detail('template-1'),
      flightPlanTemplateQueryKeys.reviewsAll,
    ]);
  });

  it('merges lifecycle responses without dropping authenticated detail context', () => {
    const detailKey = flightPlanTemplateQueryKeys.detail(mutationResponse.id);
    queryClient.setQueryData(detailKey, authenticatedDetail);

    mergeTemplateDetailResponse(queryClient, mutationResponse);

    expect(queryClient.getQueryData<FlightPlanTemplate>(detailKey)).toEqual({
      ...authenticatedDetail,
      ...mutationResponse,
    });
    expect(queryClient.getQueryData<FlightPlanTemplate>(detailKey)?.ratingEligibility).toEqual(
      authenticatedDetail.ratingEligibility,
    );
  });

  it('does not create a partial detail cache from a lifecycle response', () => {
    mergeTemplateDetailResponse(queryClient, mutationResponse);

    expect(
      queryClient.getQueryData(flightPlanTemplateQueryKeys.detail(mutationResponse.id)),
    ).toBeUndefined();
  });
});
