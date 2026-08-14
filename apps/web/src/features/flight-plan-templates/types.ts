import type {
  FlightPlan,
  FlightPlanMetadataInput,
  FlightPlanWaypoint,
  RouteWaypointInput,
} from '@web/features/flight-plans/types';

export type FlightPlanTemplateListItem = Readonly<{
  averageRating: number | null;
  author: Readonly<{ displayName: string }>;
  category: FlightPlanTemplateCategory;
  confirmedFlightCount: number;
  cover: FlightPlanTemplateCover | null;
  createdAt: string;
  description: string | null;
  id: string;
  isOwner: boolean;
  name: string;
  moderation: Readonly<{ reason: string | null }> | null;
  publishedAt: string | null;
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
  updatedAt: string;
  useCount: number;
  saveCount: number;
  savedByCurrentUser: boolean;
  usedByCurrentUser: boolean;
  versionId: string;
  versionNumber: number;
  waypointCount: number;
}>;

export type FlightPlanTemplateStatus = 'ARCHIVED' | 'DRAFT' | 'HIDDEN' | 'PUBLISHED';
export type FlightPlanTemplateCategory = 'COASTAL' | 'MOUNTAIN' | 'OTHER' | 'SCENIC' | 'URBAN';
export type FlightPlanTemplateDiscoverySort = 'MOST_SAVED' | 'MOST_USED' | 'NEWEST';

export type FlightPlanTemplatePoiType = 'PHOTO' | 'SCENIC' | 'VIDEO';

export type FlightPlanTemplatePoi = Readonly<{
  description: string | null;
  title: string;
  type: FlightPlanTemplatePoiType;
}>;

export type FlightPlanTemplateWaypoint = FlightPlanWaypoint &
  Readonly<{ poi: FlightPlanTemplatePoi | null }>;

export type FlightPlanTemplateCover = Readonly<{
  altText: string;
  height: number;
  id: string;
  url: string;
  width: number;
}>;

export type FlightPlanTemplateMedia = FlightPlanTemplateCover &
  Readonly<{
    caption: string | null;
    fullUrl: string;
    sortOrder: number;
  }>;

export type FlightPlanTemplateResponse = FlightPlanTemplateListItem &
  Readonly<{
    gallery: readonly FlightPlanTemplateMedia[];
    waypoints: readonly FlightPlanTemplateWaypoint[];
  }>;

export type FlightPlanTemplate = FlightPlanTemplateResponse &
  Readonly<{
    myRating: FlightPlanTemplateMyRating | null;
    myReview: FlightPlanTemplateMyReview | null;
    ratingEligibility: FlightPlanTemplateRatingEligibility;
  }>;

export type FlightPlanTemplateRatingEligibilityReason =
  'NOT_USED' | 'OWN_TEMPLATE' | 'TEMPLATE_NOT_AVAILABLE';

export type FlightPlanTemplateRatingEligibleVersion = Readonly<{
  hasConfirmedFlight: boolean;
  lastUsedAt: string;
  versionId: string;
  versionNumber: number;
}>;

export type FlightPlanTemplateMyRating = Readonly<{
  createdAt: string;
  score: number;
  templateVersionId: string;
  updatedAt: string;
  versionNumber: number;
}>;

export type FlightPlanTemplateMyReview = Readonly<{
  body: string;
  createdAt: string;
  id: string;
  moderationReason: string | null;
  moderationStatus: 'HIDDEN' | 'REMOVED' | 'VISIBLE';
  updatedAt: string;
}>;

export type FlightPlanTemplateReportReason =
  | 'SPAM'
  | 'MISLEADING_INFORMATION'
  | 'PRIVACY'
  | 'INTELLECTUAL_PROPERTY'
  | 'INAPPROPRIATE_CONTENT'
  | 'SAFETY_OR_LEGAL_MISREPRESENTATION'
  | 'HARASSMENT_OR_ABUSE'
  | 'PERSONAL_INFORMATION'
  | 'OFF_TOPIC'
  | 'OTHER';

export type FlightPlanTemplateReportInput = Readonly<{
  reason: FlightPlanTemplateReportReason;
  details?: string | null;
}>;

export type FlightPlanTemplateReview = Readonly<{
  body: string;
  createdAt: string;
  hasConfirmedUsage: boolean;
  id: string;
  reviewer: Readonly<{ displayName: string }>;
  score: number;
  updatedAt: string;
  version: Readonly<{ versionNumber: number }>;
}>;

export type FlightPlanTemplateReviewSort = 'NEWEST' | 'OLDEST';

export type FlightPlanTemplateReviewListPage = Readonly<{
  items: readonly FlightPlanTemplateReview[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}>;

export type FlightPlanTemplateRatingEligibility = Readonly<{
  canRate: boolean;
  eligibleVersions: readonly FlightPlanTemplateRatingEligibleVersion[];
  hasConfirmedFlight: boolean;
  hasUsedTemplate: boolean;
  reason: FlightPlanTemplateRatingEligibilityReason | null;
}>;

export type PutFlightPlanTemplateRatingInput = Readonly<{
  reviewBody?: string | null;
  score: number;
  templateVersionId?: string;
}>;

export type FlightPlanTemplateRatingMutationResponse = Readonly<{
  averageRating: number | null;
  myRating: FlightPlanTemplateMyRating;
  myReview: FlightPlanTemplateMyReview | null;
  ratingCount: number;
  ratingEligibility: FlightPlanTemplateRatingEligibility;
  reviewCount: number;
}>;

export type FlightPlanTemplatePrivateListFilter = Readonly<{
  page: number;
  pageSize: number;
  search?: string;
}>;

export type FlightPlanTemplateDiscoveryFilter = Readonly<{
  category?: FlightPlanTemplateCategory;
  maxDistanceMeters?: number;
  maxDurationSeconds?: number;
  minDistanceMeters?: number;
  minDurationSeconds?: number;
  page: number;
  pageSize: number;
  q?: string;
  sort: FlightPlanTemplateDiscoverySort;
}>;

export type FlightPlanTemplateListPage = Readonly<{
  items: readonly FlightPlanTemplateListItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}>;

export type SavedFlightPlanTemplateListItem = FlightPlanTemplateListItem &
  Readonly<{ savedAt: string }>;

export type SavedFlightPlanTemplateListPage = Omit<FlightPlanTemplateListPage, 'items'> &
  Readonly<{ items: readonly SavedFlightPlanTemplateListItem[] }>;

export type UsedFlightPlanTemplateListItem = Readonly<{
  currentAvailability: 'AVAILABLE' | 'UNAVAILABLE';
  lastUsedAt: string;
  lastUsedVersionNumber: number | null;
  relatedFlightPlan: Readonly<{ archived: boolean; id: string; name: string }>;
  template: FlightPlanTemplateListItem | null;
  templateId: string;
  timesUsedByCurrentUser: number;
}>;

export type UsedFlightPlanTemplateListPage = Omit<FlightPlanTemplateListPage, 'items'> &
  Readonly<{ items: readonly UsedFlightPlanTemplateListItem[] }>;

export type FlightPlanTemplateVersionListItem = Readonly<{
  confirmedFlightCount: number;
  createdAt: string;
  id: string;
  isCurrent: boolean;
  isPending: boolean;
  poiCount: number;
  reservePercent: string;
  routeSummary: FlightPlanTemplateListItem['routeSummary'];
  versionNumber: number;
  waypointCount: number;
}>;

export type FlightPlanTemplateVersion = FlightPlanTemplateVersionListItem &
  Readonly<{ waypoints: readonly FlightPlanTemplateWaypoint[] }>;

export type CreateFlightPlanTemplateInput = Readonly<{
  category: FlightPlanTemplateCategory;
  description?: string;
  name: string;
  sourceFlightPlanId: string;
}>;

export type UpdateFlightPlanTemplateInput = Readonly<{
  category?: FlightPlanTemplateCategory;
  description?: string | null;
  name?: string;
}>;

export type UseFlightPlanTemplateInput = FlightPlanMetadataInput &
  Readonly<{ waypoints: readonly RouteWaypointInput[] }>;

export type UseFlightPlanTemplateResponse = FlightPlan;

export type CreateFlightPlanTemplateVersionInput = Readonly<{ sourceFlightPlanId: string }>;

export type UpdateFlightPlanTemplateWaypointPoiInput = Readonly<{
  poi: FlightPlanTemplatePoi | null;
}>;

export type UpdateFlightPlanTemplateMediaInput = Readonly<{
  altText?: string;
  caption?: string | null;
}>;
