import type { WaypointResponse } from '@api/modules/flight-plans/dto/flight-plan.response';

import type { FlightPlanTemplate } from '../entities/flight-plan-template.entity';
import type { FlightPlanTemplateStatus } from '../entities/flight-plan-template.enums';
import type { FlightPlanTemplateVersion } from '../entities/flight-plan-template-version.entity';

const fallbackAuthorDisplayName = 'Người dùng SkyRoute';

export type PublicFlightPlanTemplateAuthorResponse = Readonly<{
  displayName: string;
}>;

export type FlightPlanTemplateListItemResponse = Readonly<{
  author: PublicFlightPlanTemplateAuthorResponse;
  createdAt: Date;
  description: string | null;
  id: string;
  isOwner: boolean;
  name: string;
  publishedAt: Date | null;
  reservePercent: string;
  status: FlightPlanTemplateStatus;
  updatedAt: Date;
  versionId: string;
  versionNumber: number;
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
    id: template.id,
    isOwner,
    name: template.name,
    description: template.description,
    status: template.status,
    publishedAt: template.publishedAt,
    reservePercent: version.reservePercent,
    versionId: version.id,
    versionNumber: version.versionNumber,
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
): FlightPlanTemplateResponse {
  return {
    ...toFlightPlanTemplateListItemResponse(
      template,
      version,
      waypoints.length,
      isOwner,
      authorDisplayName,
    ),
    waypoints,
  };
}
