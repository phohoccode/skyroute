import type { WaypointResponse } from '@api/modules/flight-plans/dto/flight-plan.response';

import type { FlightPlanTemplate } from '../entities/flight-plan-template.entity';
import {
  FlightPlanTemplateCategory,
  type FlightPlanTemplateStatus,
} from '../entities/flight-plan-template.enums';
import type { FlightPlanTemplateVersion } from '../entities/flight-plan-template-version.entity';

const fallbackAuthorDisplayName = 'Người dùng SkyRoute';

export type PublicFlightPlanTemplateAuthorResponse = Readonly<{
  displayName: string;
}>;

export type FlightPlanTemplateListItemResponse = Readonly<{
  author: PublicFlightPlanTemplateAuthorResponse;
  category: FlightPlanTemplateCategory;
  createdAt: Date;
  description: string | null;
  id: string;
  isOwner: boolean;
  name: string;
  publishedAt: Date | null;
  reservePercent: string;
  location: Readonly<{
    label: string;
    locality: string | null;
    region: string | null;
  }> | null;
  routeSummary: Readonly<{
    bounds: Readonly<{ east: number; north: number; south: number; west: number }>;
    centroid: Readonly<{ latitude: number; longitude: number }>;
    distanceMeters: string;
    durationSeconds: string;
  }>;
  status: FlightPlanTemplateStatus;
  updatedAt: Date;
  versionId: string;
  versionNumber: number;
  usageCount: number;
  waypointCount: number;
}>;

export type FlightPlanTemplateResponse = FlightPlanTemplateListItemResponse &
  Readonly<{ waypoints: readonly WaypointResponse[] }>;

export function toFlightPlanTemplateListItemResponse(
  template: FlightPlanTemplate,
  version: FlightPlanTemplateVersion,
  waypointCount: number,
  isOwner: boolean,
  authorDisplayName?: string | null,
  usageCount = 0,
): FlightPlanTemplateListItemResponse {
  return {
    author: {
      displayName:
        authorDisplayName === null ||
        authorDisplayName === undefined ||
        authorDisplayName.trim().length === 0
          ? fallbackAuthorDisplayName
          : authorDisplayName.trim(),
    },
    category: template.category ?? FlightPlanTemplateCategory.OTHER,
    id: template.id,
    isOwner,
    name: template.name,
    description: template.description,
    status: template.status,
    publishedAt: template.publishedAt,
    reservePercent: version.reservePercent,
    location:
      template.locationLabel === null || template.locationLabel === undefined
        ? null
        : {
            label: template.locationLabel,
            locality: template.locality,
            region: template.region,
          },
    routeSummary: {
      bounds: version.routeBounds,
      centroid: {
        latitude: Number(version.centroidLatitude),
        longitude: Number(version.centroidLongitude),
      },
      distanceMeters: version.routeDistanceMeters,
      durationSeconds: version.routeDurationSeconds,
    },
    versionId: version.id,
    versionNumber: version.versionNumber,
    usageCount,
    waypointCount,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
  };
}

export function toFlightPlanTemplateResponse(
  template: FlightPlanTemplate,
  version: FlightPlanTemplateVersion,
  waypoints: readonly WaypointResponse[],
  isOwner: boolean,
  authorDisplayName?: string | null,
  usageCount = 0,
): FlightPlanTemplateResponse {
  return {
    ...toFlightPlanTemplateListItemResponse(
      template,
      version,
      waypoints.length,
      isOwner,
      authorDisplayName,
      usageCount,
    ),
    waypoints,
  };
}
