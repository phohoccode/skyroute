import type {
  FlightPlan,
  FlightPlanMetadataInput,
  FlightPlanWaypoint,
  RouteWaypointInput,
} from '@web/features/flight-plans/types';

export type FlightPlanTemplateListItem = Readonly<{
  author: Readonly<{ displayName: string }>;
  createdAt: string;
  description: string | null;
  id: string;
  isOwner: boolean;
  name: string;
  publishedAt: string | null;
  reservePercent: string;
  status: FlightPlanTemplateStatus;
  updatedAt: string;
  versionId: string;
  versionNumber: number;
  waypointCount: number;
}>;

export type FlightPlanTemplateStatus = 'ARCHIVED' | 'DRAFT' | 'HIDDEN' | 'PUBLISHED';

export type FlightPlanTemplate = FlightPlanTemplateListItem &
  Readonly<{ waypoints: readonly FlightPlanWaypoint[] }>;

export type FlightPlanTemplateListFilter = Readonly<{
  page: number;
  pageSize: number;
  search?: string;
}>;

export type FlightPlanTemplateListPage = Readonly<{
  items: readonly FlightPlanTemplateListItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}>;

export type CreateFlightPlanTemplateInput = Readonly<{
  description?: string;
  name: string;
  sourceFlightPlanId: string;
}>;

export type UpdateFlightPlanTemplateInput = Readonly<{
  description?: string | null;
  name?: string;
}>;

export type UseFlightPlanTemplateInput = FlightPlanMetadataInput &
  Readonly<{ waypoints: readonly RouteWaypointInput[] }>;

export type UseFlightPlanTemplateResponse = FlightPlan;
