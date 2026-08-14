import type { WaypointResponse } from '@api/modules/flight-plans/dto/flight-plan.response';

import type { FlightPlanTemplate } from '../entities/flight-plan-template.entity';
import {
  FlightPlanTemplateCategory,
  type FlightPlanTemplatePoiType,
  type FlightPlanTemplateReviewModerationStatus,
  FlightPlanTemplateStatus,
} from '../entities/flight-plan-template.enums';
import type { FlightPlanTemplateVersion } from '../entities/flight-plan-template-version.entity';

const fallbackAuthorDisplayName = 'Người dùng SkyRoute';

export type PublicFlightPlanTemplateAuthorResponse = Readonly<{
  displayName: string;
}>;

export type FlightPlanTemplatePoiResponse = Readonly<{
  description: string | null;
  title: string;
  type: FlightPlanTemplatePoiType;
}>;

export type FlightPlanTemplateCoverResponse = Readonly<{
  altText: string;
  height: number;
  id: string;
  url: string;
  width: number;
}>;

export type FlightPlanTemplateMediaResponse = FlightPlanTemplateCoverResponse &
  Readonly<{
    caption: string | null;
    fullUrl: string;
    sortOrder: number;
  }>;

export type FlightPlanTemplateWaypointResponse = WaypointResponse &
  Readonly<{ poi: FlightPlanTemplatePoiResponse | null }>;

export type FlightPlanTemplateListItemResponse = Readonly<{
  averageRating: number | null;
  author: PublicFlightPlanTemplateAuthorResponse;
  category: FlightPlanTemplateCategory;
  confirmedFlightCount: number;
  cover: FlightPlanTemplateCoverResponse | null;
  createdAt: Date;
  description: string | null;
  id: string;
  isOwner: boolean;
  name: string;
  moderation: Readonly<{ reason: string | null }> | null;
  publishedAt: Date | null;
  ratingCount: number;
  reviewCount: number;
  poiCount: number;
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
  useCount: number;
  saveCount: number;
  savedByCurrentUser: boolean;
  usedByCurrentUser: boolean;
  waypointCount: number;
}>;

export type FlightPlanTemplateResponse = FlightPlanTemplateListItemResponse &
  Readonly<{
    gallery: readonly FlightPlanTemplateMediaResponse[];
    waypoints: readonly FlightPlanTemplateWaypointResponse[];
  }>;

export type FlightPlanTemplateRatingEligibilityReason =
  'NOT_USED' | 'OWN_TEMPLATE' | 'TEMPLATE_NOT_AVAILABLE';

export type FlightPlanTemplateRatingEligibleVersionResponse = Readonly<{
  hasConfirmedFlight: boolean;
  lastUsedAt: Date;
  versionId: string;
  versionNumber: number;
}>;

export type FlightPlanTemplateMyRatingResponse = Readonly<{
  createdAt: Date;
  score: number;
  templateVersionId: string;
  updatedAt: Date;
  versionNumber: number;
}>;

export type FlightPlanTemplateMyReviewResponse = Readonly<{
  body: string;
  createdAt: Date;
  id: string;
  moderationReason: string | null;
  moderationStatus: FlightPlanTemplateReviewModerationStatus;
  updatedAt: Date;
}>;

export type FlightPlanTemplateReviewResponse = Readonly<{
  body: string;
  createdAt: Date;
  hasConfirmedUsage: boolean;
  id: string;
  reviewer: Readonly<{ displayName: string }>;
  score: number;
  updatedAt: Date;
  version: Readonly<{ versionNumber: number }>;
}>;

export type FlightPlanTemplateReviewListResponse = Readonly<{
  items: readonly FlightPlanTemplateReviewResponse[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}>;

export type FlightPlanTemplateRatingEligibilityResponse = Readonly<{
  canRate: boolean;
  eligibleVersions: readonly FlightPlanTemplateRatingEligibleVersionResponse[];
  hasConfirmedFlight: boolean;
  hasUsedTemplate: boolean;
  reason: FlightPlanTemplateRatingEligibilityReason | null;
}>;

export type FlightPlanTemplateDetailResponse = FlightPlanTemplateResponse &
  Readonly<{
    myRating: FlightPlanTemplateMyRatingResponse | null;
    myReview: FlightPlanTemplateMyReviewResponse | null;
    ratingEligibility: FlightPlanTemplateRatingEligibilityResponse;
  }>;

export type FlightPlanTemplateRatingMutationResponse = Readonly<{
  averageRating: number | null;
  myRating: FlightPlanTemplateMyRatingResponse;
  myReview: FlightPlanTemplateMyReviewResponse | null;
  ratingCount: number;
  ratingEligibility: FlightPlanTemplateRatingEligibilityResponse;
  reviewCount: number;
}>;

export function toFlightPlanTemplateListItemResponse(
  template: FlightPlanTemplate,
  version: FlightPlanTemplateVersion,
  waypointCount: number,
  isOwner: boolean,
  authorDisplayName?: string | null,
  useCount = 0,
  saveCount = 0,
  savedByCurrentUser = false,
  usedByCurrentUser = false,
  poiCount = 0,
  confirmedFlightCount = 0,
  averageRating: number | null = null,
  ratingCount = 0,
  reviewCount = 0,
): FlightPlanTemplateListItemResponse {
  return {
    averageRating,
    author: {
      displayName:
        authorDisplayName === null ||
        authorDisplayName === undefined ||
        authorDisplayName.trim().length === 0
          ? fallbackAuthorDisplayName
          : authorDisplayName.trim(),
    },
    category: template.category ?? FlightPlanTemplateCategory.OTHER,
    confirmedFlightCount,
    cover: null,
    id: template.id,
    isOwner,
    name: template.name,
    moderation:
      isOwner && template.status === FlightPlanTemplateStatus.HIDDEN
        ? { reason: template.moderationReason }
        : null,
    description: template.description,
    status: template.status,
    publishedAt: template.publishedAt,
    ratingCount,
    reviewCount,
    poiCount,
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
    useCount,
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
  waypoints: readonly FlightPlanTemplateWaypointResponse[],
  isOwner: boolean,
  authorDisplayName?: string | null,
  useCount = 0,
  saveCount = 0,
  savedByCurrentUser = false,
  usedByCurrentUser = false,
  confirmedFlightCount = 0,
  averageRating: number | null = null,
  ratingCount = 0,
  reviewCount = 0,
): FlightPlanTemplateResponse {
  return {
    ...toFlightPlanTemplateListItemResponse(
      template,
      version,
      waypoints.length,
      isOwner,
      authorDisplayName,
      useCount,
      saveCount,
      savedByCurrentUser,
      usedByCurrentUser,
      waypoints.filter((waypoint) => waypoint.poi !== null).length,
      confirmedFlightCount,
      averageRating,
      ratingCount,
      reviewCount,
    ),
    gallery: [],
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
  confirmedFlightCount: number;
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
  poiCount: number;
}>;

export type FlightPlanTemplateVersionResponse = FlightPlanTemplateVersionListItemResponse &
  Readonly<{ waypoints: readonly FlightPlanTemplateWaypointResponse[] }>;

export function toFlightPlanTemplateVersionListItemResponse(
  version: FlightPlanTemplateVersion,
  template: Pick<FlightPlanTemplate, 'currentVersionId' | 'pendingVersionId'>,
  poiCount = 0,
  confirmedFlightCount = 0,
): FlightPlanTemplateVersionListItemResponse {
  return {
    confirmedFlightCount,
    createdAt: version.createdAt,
    id: version.id,
    isCurrent: version.id === template.currentVersionId,
    isPending: version.id === template.pendingVersionId,
    poiCount,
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
  waypoints: readonly FlightPlanTemplateWaypointResponse[],
  confirmedFlightCount = 0,
): FlightPlanTemplateVersionResponse {
  return {
    ...toFlightPlanTemplateVersionListItemResponse(
      version,
      template,
      waypoints.filter((waypoint) => waypoint.poi !== null).length,
      confirmedFlightCount,
    ),
    waypoints,
  };
}
