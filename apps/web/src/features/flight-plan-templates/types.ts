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
  versionId: string;
  versionNumber: number;
  waypointCount: number;
}>;

export type FlightPlanTemplateStatus = 'ARCHIVED' | 'DRAFT' | 'HIDDEN' | 'PUBLISHED';
export type FlightPlanTemplateCategory = 'COASTAL' | 'MOUNTAIN' | 'OTHER' | 'SCENIC' | 'URBAN';
export type FlightPlanTemplateDiscoverySort = 'MOST_USED' | 'NEWEST';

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
