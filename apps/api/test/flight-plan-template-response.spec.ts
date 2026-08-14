import { describe, expect, it } from 'vitest';

import {
  toFlightPlanTemplateListItemResponse,
  toFlightPlanTemplateResponse,
} from '@api/modules/flight-plan-templates/dto/flight-plan-template.response';
import {
  FlightPlanTemplateCategory,
  FlightPlanTemplatePoiType,
  FlightPlanTemplateStatus,
} from '@api/modules/flight-plan-templates/entities/flight-plan-template.enums';
import type { FlightPlanTemplate } from '@api/modules/flight-plan-templates/entities/flight-plan-template.entity';
import type { FlightPlanTemplateVersion } from '@api/modules/flight-plan-templates/entities/flight-plan-template-version.entity';
import { WaypointType } from '@api/modules/flight-plans/entities/flight-plan.enums';

describe('flight plan template public response', () => {
  it('exposes only the public author display name with reusable metadata', () => {
    const template = {
      id: '10',
      ownerId: '20',
      sourceFlightPlanId: '30',
      name: 'Public route',
      description: 'Reusable route',
      category: FlightPlanTemplateCategory.SCENIC,
      averageRating: null,
      locationLabel: 'Ho Chi Minh City, Vietnam',
      locality: 'Ho Chi Minh City',
      region: 'Southern Vietnam',
      status: FlightPlanTemplateStatus.PUBLISHED,
      currentVersionId: '40',
      publishedAt: new Date('2026-08-08T00:00:00.000Z'),
      createdAt: new Date('2026-08-07T00:00:00.000Z'),
      updatedAt: new Date('2026-08-08T00:00:00.000Z'),
    } as unknown as FlightPlanTemplate;
    const version = {
      id: '40',
      templateId: '10',
      versionNumber: 1,
      reservePercent: '20.00',
      routeDistanceMeters: '1200.000',
      routeDurationSeconds: '300.000',
      waypointCount: 3,
      centroidLatitude: '10.7700000',
      centroidLongitude: '106.7000000',
      routeBounds: { east: 106.8, north: 10.8, south: 10.7, west: 106.6 },
      createdAt: new Date('2026-08-07T00:00:00.000Z'),
    } as FlightPlanTemplateVersion;

    const response = toFlightPlanTemplateListItemResponse(
      template,
      version,
      3,
      false,
      'Nguyễn Quốc Việt',
    );

    expect(response).toMatchObject({
      id: '10',
      isOwner: false,
      author: { displayName: 'Nguyễn Quốc Việt' },
      status: FlightPlanTemplateStatus.PUBLISHED,
      versionId: '40',
      waypointCount: 3,
      category: FlightPlanTemplateCategory.SCENIC,
      confirmedFlightCount: 0,
      location: {
        label: 'Ho Chi Minh City, Vietnam',
        locality: 'Ho Chi Minh City',
        region: 'Southern Vietnam',
      },
      routeSummary: {
        bounds: { east: 106.8, north: 10.8, south: 10.7, west: 106.6 },
        centroid: { latitude: 10.77, longitude: 106.7 },
        distanceMeters: '1200.000',
        durationSeconds: '300.000',
      },
      useCount: 0,
      saveCount: 0,
      savedByCurrentUser: false,
      usedByCurrentUser: false,
      poiCount: 0,
      ratingCount: 0,
    });
    expect(response).not.toHaveProperty('sourceFlightPlanId');
    expect(response).not.toHaveProperty('ownerId');
    expect(response).not.toHaveProperty('email');
    expect(response.author).not.toHaveProperty('email');
    expect(response).not.toHaveProperty('owner');
    expect(JSON.stringify(response)).not.toMatch(/password|session|ownerId/i);
  });

  it.each([undefined, null, '', '   '])(
    'uses a public-safe fallback for a missing author display name (%s)',
    (displayName) => {
      const template = {
        id: '10',
        status: FlightPlanTemplateStatus.PUBLISHED,
      } as FlightPlanTemplate;
      const version = {
        id: '40',
        versionNumber: 1,
        reservePercent: '20.00',
      } as FlightPlanTemplateVersion;

      const response = toFlightPlanTemplateListItemResponse(
        template,
        version,
        3,
        false,
        displayName,
      );

      expect(response.author).toEqual({ displayName: 'Người dùng SkyRoute' });
    },
  );

  it('trims an author display name before presentation', () => {
    const response = toFlightPlanTemplateListItemResponse(
      { id: '10', status: FlightPlanTemplateStatus.PUBLISHED } as FlightPlanTemplate,
      { id: '40', versionNumber: 1, reservePercent: '20.00' } as FlightPlanTemplateVersion,
      3,
      false,
      '  Nguyễn Quốc Việt  ',
    );

    expect(response.author.displayName).toBe('Nguyễn Quốc Việt');
  });

  it('exposes nested public POI content and derives the count without private source data', () => {
    const response = toFlightPlanTemplateResponse(
      {
        id: '10',
        name: 'Tuyến biển',
        status: FlightPlanTemplateStatus.PUBLISHED,
      } as FlightPlanTemplate,
      { id: '40', reservePercent: '20.00', versionNumber: 2 } as FlightPlanTemplateVersion,
      [
        {
          altitudeMeters: '30.000',
          hoverSeconds: '0.00',
          id: '50',
          latitude: 10,
          longitude: 106,
          order: 0,
          poi: null,
          speedMps: '5.000',
          type: WaypointType.HOME,
        },
        {
          altitudeMeters: '40.000',
          hoverSeconds: '5.00',
          id: '51',
          latitude: 10.1,
          longitude: 106.1,
          order: 1,
          poi: {
            description: '<script>alert(1)</script>',
            title: 'Hải đăng',
            type: FlightPlanTemplatePoiType.VIDEO,
          },
          speedMps: '6.000',
          type: WaypointType.WAYPOINT,
        },
      ],
      false,
      'Tác giả',
    );

    expect(response.poiCount).toBe(1);
    expect(response.waypoints[1]?.poi).toEqual({
      description: '<script>alert(1)</script>',
      title: 'Hải đăng',
      type: FlightPlanTemplatePoiType.VIDEO,
    });
    expect(response).not.toHaveProperty('sourceFlightPlanId');
    expect(JSON.stringify(response)).not.toMatch(/ownerId|email|analysis|weather/i);
  });
});
