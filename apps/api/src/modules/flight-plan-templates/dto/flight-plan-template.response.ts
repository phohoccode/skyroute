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
  saveCount: number;
  savedByCurrentUser: boolean;
  usedByCurrentUser: boolean;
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
  saveCount = 0,
  savedByCurrentUser = false,
  usedByCurrentUser = false,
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
    saveCount,
    savedByCurrentUser,
    usedByCurrentUser,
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
  saveCount = 0,
  savedByCurrentUser = false,
  usedByCurrentUser = false,
): FlightPlanTemplateResponse {
  return {
    ...toFlightPlanTemplateListItemResponse(
      template,
      version,
      waypoints.length,
      isOwner,
      authorDisplayName,
      usageCount,
      saveCount,
      savedByCurrentUser,
      usedByCurrentUser,
    ),
    waypoints,
  };
}

export type SavedFlightPlanTemplateListItemResponse = FlightPlanTemplateListItemResponse &
  Readonly<{ savedAt: Date }>;

export type UsedFlightPlanTemplateListItemResponse = Readonly<{
  currentAvailability: 'AVAILABLE' | 'UNAVAILABLE';
  lastUsedAt: Date;
  lastUsedVersionNumber: number | null;
  relatedFlightPlan: Readonly<{ archived: boolean; id: string; name: string }>;
  template: FlightPlanTemplateListItemResponse | null;
  templateId: string;
  timesUsedByCurrentUser: number;
}>;

export type FlightPlanTemplateVersionListItemResponse = Readonly<{
  createdAt: Date;
  id: string;
  isCurrent: boolean;
  isPending: boolean;
  reservePercent: string;
  routeSummary: Readonly<{
    bounds: Readonly<{ east: number; north: number; south: number; west: number }>;
    centroid: Readonly<{ latitude: number; longitude: number }>;
    distanceMeters: string;
    durationSeconds: string;
  }>;
  versionNumber: number;
  waypointCount: number;
}>;

export type FlightPlanTemplateVersionResponse = FlightPlanTemplateVersionListItemResponse &
  Readonly<{ waypoints: readonly WaypointResponse[] }>;

export function toFlightPlanTemplateVersionListItemResponse(
  version: FlightPlanTemplateVersion,
  template: Pick<FlightPlanTemplate, 'currentVersionId' | 'pendingVersionId'>,
): FlightPlanTemplateVersionListItemResponse {
  return {
    createdAt: version.createdAt,
    id: version.id,
    isCurrent: version.id === template.currentVersionId,
    isPending: version.id === template.pendingVersionId,
    reservePercent: version.reservePercent,
    routeSummary: {
      bounds: version.routeBounds,
      centroid: {
        latitude: Number(version.centroidLatitude),
        longitude: Number(version.centroidLongitude),
      },
      distanceMeters: version.routeDistanceMeters,
      durationSeconds: version.routeDurationSeconds,
    },
    versionNumber: version.versionNumber,
    waypointCount: version.waypointCount,
  };
}

export function toFlightPlanTemplateVersionResponse(
  version: FlightPlanTemplateVersion,
  template: Pick<FlightPlanTemplate, 'currentVersionId' | 'pendingVersionId'>,
  waypoints: readonly WaypointResponse[],
): FlightPlanTemplateVersionResponse {
  return {
    ...toFlightPlanTemplateVersionListItemResponse(version, template),
    waypoints,
  };
}
