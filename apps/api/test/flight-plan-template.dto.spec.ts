import { describe, expect, it } from 'vitest';

import {
  createFlightPlanTemplateSchema,
  discoverFlightPlanTemplatesSchema,
  listFlightPlanTemplatesSchema,
  updateFlightPlanTemplateSchema,
  useFlightPlanTemplateSchema,
  updateFlightPlanTemplateWaypointPoiSchema,
  reorderFlightPlanTemplateMediaSchema,
  setFlightPlanTemplateCoverSchema,
  updateFlightPlanTemplateMediaSchema,
  uploadFlightPlanTemplateMediaSchema,
  putFlightPlanTemplateRatingSchema,
  listFlightPlanTemplateReviewsSchema,
} from '@api/modules/flight-plan-templates/dto/flight-plan-template.dto';
import {
  FlightPlanTemplateCategory,
  FlightPlanTemplateDiscoverySort,
  FlightPlanTemplatePoiType,
} from '@api/modules/flight-plan-templates/entities/flight-plan-template.enums';

describe('flight plan template DTOs', () => {
  it('accepts only owner-independent snapshot metadata', () => {
    expect(
      createFlightPlanTemplateSchema.parse({
        sourceFlightPlanId: '10',
        name: '  Khảo sát tuyến A  ',
        description: '  Bay kiểm tra định kỳ  ',
      }),
    ).toEqual({
      category: FlightPlanTemplateCategory.OTHER,
      sourceFlightPlanId: '10',
      name: 'Khảo sát tuyến A',
      description: 'Bay kiểm tra định kỳ',
    });
    expect(
      createFlightPlanTemplateSchema.safeParse({
        sourceFlightPlanId: '10',
        name: 'Mẫu',
        ownerId: '99',
      }).success,
    ).toBe(false);
  });

  it('normalizes an empty description and limits metadata', () => {
    expect(
      createFlightPlanTemplateSchema.parse({
        sourceFlightPlanId: '10',
        name: 'Mẫu',
        description: '   ',
      }).description,
    ).toBeNull();
    expect(
      createFlightPlanTemplateSchema.safeParse({
        sourceFlightPlanId: '10',
        name: 'Mẫu',
        description: 'x'.repeat(1001),
      }).success,
    ).toBe(false);
  });

  it('requires a metadata update and supports clearing the description', () => {
    expect(updateFlightPlanTemplateSchema.safeParse({}).success).toBe(false);
    expect(updateFlightPlanTemplateSchema.parse({ description: null })).toEqual({
      description: null,
    });
  });

  it('applies bounded private-list pagination', () => {
    expect(listFlightPlanTemplatesSchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(listFlightPlanTemplatesSchema.safeParse({ pageSize: 101 }).success).toBe(false);
  });

  it('normalizes public discovery filters and defaults', () => {
    expect(
      discoverFlightPlanTemplatesSchema.parse({
        category: FlightPlanTemplateCategory.COASTAL,
        maxDistanceMeters: '5000',
        minDistanceMeters: '1000',
        q: '  Vung   Tau  ',
        sort: FlightPlanTemplateDiscoverySort.MOST_USED,
      }),
    ).toEqual({
      category: FlightPlanTemplateCategory.COASTAL,
      maxDistanceMeters: 5000,
      minDistanceMeters: 1000,
      page: 1,
      pageSize: 20,
      q: 'Vung Tau',
      sort: FlightPlanTemplateDiscoverySort.MOST_USED,
    });
    expect(discoverFlightPlanTemplatesSchema.parse({})).toMatchObject({
      page: 1,
      pageSize: 20,
      sort: FlightPlanTemplateDiscoverySort.NEWEST,
    });
  });

  it('rejects unsupported discovery values and inverted ranges', () => {
    expect(discoverFlightPlanTemplatesSchema.safeParse({ category: 'INSPECTION' }).success).toBe(
      false,
    );
    expect(discoverFlightPlanTemplatesSchema.safeParse({ sort: 'MOST_SAVED' }).success).toBe(true);
    expect(
      discoverFlightPlanTemplatesSchema.safeParse({
        maxDistanceMeters: 100,
        minDistanceMeters: 200,
      }).success,
    ).toBe(false);
    expect(
      discoverFlightPlanTemplatesSchema.safeParse({
        maxDurationSeconds: 60,
        minDurationSeconds: 120,
      }).success,
    ).toBe(false);
  });

  it('reuses the current Flight Plan device and schedule contract', () => {
    expect(
      useFlightPlanTemplateSchema.safeParse({
        name: 'Kế hoạch từ mẫu',
        userDroneId: '1',
        batteryId: '2',
        scheduledAt: '2030-01-01T10:00:00.000Z',
        reservePercent: 25,
      }).success,
    ).toBe(true);
    expect(
      useFlightPlanTemplateSchema.safeParse({
        name: 'Kế hoạch từ mẫu',
        userDroneId: '1',
        batteryId: '2',
        scheduledAt: 'invalid',
      }).success,
    ).toBe(false);
  });

  it('validates optional waypoint POI content as a strict canonical object', () => {
    expect(
      updateFlightPlanTemplateWaypointPoiSchema.parse({
        poi: {
          description: '  Quay panorama hướng biển.  ',
          title: '  Hải đăng Vũng Tàu  ',
          type: FlightPlanTemplatePoiType.VIDEO,
        },
      }),
    ).toEqual({
      poi: {
        description: 'Quay panorama hướng biển.',
        title: 'Hải đăng Vũng Tàu',
        type: FlightPlanTemplatePoiType.VIDEO,
      },
    });
    expect(updateFlightPlanTemplateWaypointPoiSchema.parse({ poi: null })).toEqual({ poi: null });
    expect(
      updateFlightPlanTemplateWaypointPoiSchema.safeParse({
        poi: { title: 'Điểm', type: 'TRANSITION' },
      }).success,
    ).toBe(false);
    expect(
      updateFlightPlanTemplateWaypointPoiSchema.safeParse({
        poi: { title: '   ', type: 'PHOTO' },
      }).success,
    ).toBe(false);
    expect(
      updateFlightPlanTemplateWaypointPoiSchema.safeParse({
        poi: { title: 'x'.repeat(161), type: 'SCENIC' },
      }).success,
    ).toBe(false);
    expect(
      updateFlightPlanTemplateWaypointPoiSchema.safeParse({
        poi: { description: 'x'.repeat(1001), title: 'Điểm', type: 'VIDEO' },
      }).success,
    ).toBe(false);
  });

  it('normalizes strict media metadata and rejects client-controlled technical fields', () => {
    expect(
      uploadFlightPlanTemplateMediaSchema.parse({
        altText: '  Drone bay trÃªn bá» biá»ƒn  ',
        caption: '  Buá»•i sÃ¡ng  ',
      }),
    ).toEqual({ altText: 'Drone bay trÃªn bá» biá»ƒn', caption: 'Buá»•i sÃ¡ng' });
    expect(uploadFlightPlanTemplateMediaSchema.safeParse({ altText: '   ' }).success).toBe(false);
    expect(
      uploadFlightPlanTemplateMediaSchema.safeParse({ altText: 'Ảnh', storageKey: 'user/key' })
        .success,
    ).toBe(false);
    expect(updateFlightPlanTemplateMediaSchema.parse({ caption: '   ' })).toEqual({
      caption: null,
    });
    expect(updateFlightPlanTemplateMediaSchema.safeParse({}).success).toBe(false);
  });

  it('requires a same-resource cover id and a complete duplicate-free gallery order', () => {
    expect(setFlightPlanTemplateCoverSchema.parse({ mediaId: '12' })).toEqual({ mediaId: '12' });
    expect(reorderFlightPlanTemplateMediaSchema.parse({ mediaIds: ['3', '2', '1'] })).toEqual({
      mediaIds: ['3', '2', '1'],
    });
    expect(reorderFlightPlanTemplateMediaSchema.safeParse({ mediaIds: ['1', '1'] }).success).toBe(
      false,
    );
  });

  it('accepts only an integer 1-5 rating and optional canonical version id', () => {
    expect(putFlightPlanTemplateRatingSchema.parse({ score: 5 })).toEqual({ score: 5 });
    expect(putFlightPlanTemplateRatingSchema.parse({ score: 3, templateVersionId: '12' })).toEqual({
      score: 3,
      templateVersionId: '12',
    });
    expect(putFlightPlanTemplateRatingSchema.safeParse({ score: 0 }).success).toBe(false);
    expect(putFlightPlanTemplateRatingSchema.safeParse({ score: 6 }).success).toBe(false);
    expect(putFlightPlanTemplateRatingSchema.safeParse({ score: 4.5 }).success).toBe(false);
    expect(putFlightPlanTemplateRatingSchema.safeParse({ score: 5, userId: '99' }).success).toBe(
      false,
    );
  });

  it('normalizes optional review text and bounds public review pagination/sort', () => {
    expect(
      putFlightPlanTemplateRatingSchema.parse({
        reviewBody: '  Lộ trình dễ theo dõi.  ',
        score: 5,
      }),
    ).toEqual({ reviewBody: 'Lộ trình dễ theo dõi.', score: 5 });
    expect(putFlightPlanTemplateRatingSchema.parse({ reviewBody: '   ', score: 4 })).toEqual({
      reviewBody: null,
      score: 4,
    });
    expect(
      putFlightPlanTemplateRatingSchema.safeParse({ reviewBody: 'x'.repeat(1501), score: 4 })
        .success,
    ).toBe(false);
    expect(listFlightPlanTemplateReviewsSchema.parse({})).toEqual({
      page: 1,
      pageSize: 10,
      sort: 'NEWEST',
    });
    expect(
      listFlightPlanTemplateReviewsSchema.parse({ page: '2', pageSize: '20', sort: 'OLDEST' }),
    ).toEqual({ page: 2, pageSize: 20, sort: 'OLDEST' });
    expect(listFlightPlanTemplateReviewsSchema.safeParse({ pageSize: 51 }).success).toBe(false);
    expect(listFlightPlanTemplateReviewsSchema.safeParse({ sort: 'MOST_HELPFUL' }).success).toBe(
      false,
    );
  });
});
