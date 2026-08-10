import type {
  FlightPlan,
  FlightPlanMetadataInput,
  FlightPlanWaypoint,
  RouteWaypointInput,
} from '@web/features/flight-plans/types';

export type FlightPlanTemplateListItem = Readonly<{
  author: Readonly<{ displayName: string }>;
  category: FlightPlanTemplateCategory;
  createdAt: string;
  description: string | null;
  id: string;
  isOwner: boolean;
  name: string;
  publishedAt: string | null;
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
  usageCount: number;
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

export type FlightPlanTemplate = FlightPlanTemplateListItem &
  Readonly<{ waypoints: readonly FlightPlanWaypoint[] }>;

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
  createdAt: string;
  id: string;
  isCurrent: boolean;
  isPending: boolean;
  reservePercent: string;
  routeSummary: FlightPlanTemplateListItem['routeSummary'];
  versionNumber: number;
  waypointCount: number;
}>;

export type FlightPlanTemplateVersion = FlightPlanTemplateVersionListItem &
  Readonly<{ waypoints: readonly FlightPlanWaypoint[] }>;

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
