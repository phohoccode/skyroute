import type { WaypointResponse } from '@api/modules/flight-plans/dto/flight-plan.response';

import type { FlightPlanTemplate } from '../entities/flight-plan-template.entity';

export type FlightPlanTemplateListItemResponse = Readonly<{
  createdAt: Date;
  description: string | null;
  id: string;
  name: string;
  reservePercent: string;
  sourceFlightPlanId: string | null;
  updatedAt: Date;
  waypointCount: number;
}>;

export type FlightPlanTemplateResponse = FlightPlanTemplateListItemResponse &
  Readonly<{ waypoints: readonly WaypointResponse[] }>;

export function toFlightPlanTemplateListItemResponse(
  template: FlightPlanTemplate,
  waypointCount: number,
): FlightPlanTemplateListItemResponse {
  return {
    id: template.id,
    sourceFlightPlanId: template.sourceFlightPlanId,
    name: template.name,
    description: template.description,
    reservePercent: template.reservePercent,
    waypointCount,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
  };
}

export function toFlightPlanTemplateResponse(
  template: FlightPlanTemplate,
  waypoints: readonly WaypointResponse[],
): FlightPlanTemplateResponse {
  return { ...toFlightPlanTemplateListItemResponse(template, waypoints.length), waypoints };
}
