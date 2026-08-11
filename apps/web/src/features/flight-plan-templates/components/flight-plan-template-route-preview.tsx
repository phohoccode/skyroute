'use client';

import { LazyRouteMap } from '@web/features/flight-plans/components/lazy-route-map';

import type { FlightPlanTemplate } from '../types';

const noop = (): void => undefined;

export function FlightPlanTemplateRoutePreview({
  onSelectWaypoint = noop,
  selectedWaypointId = null,
  template,
}: Readonly<{
  onSelectWaypoint?(waypointId: string): void;
  selectedWaypointId?: string | null;
  template: Pick<FlightPlanTemplate, 'waypoints'>;
}>) {
  const points = template.waypoints.map((waypoint) => ({
    clientId: `template-waypoint-${waypoint.id}`,
    latitude: waypoint.latitude,
    longitude: waypoint.longitude,
    type: waypoint.type,
  }));
  return (
    <div aria-label="Bản xem trước lộ trình chỉ đọc">
      <LazyRouteMap
        fitInitialRoute
        interactionMode={null}
        isEditable={false}
        layoutVersion={0}
        onMapClick={noop}
        onPointDragEnd={noop}
        onSelectPoint={(clientId) => onSelectWaypoint(clientId.replace('template-waypoint-', ''))}
        points={points}
        selectedClientId={
          selectedWaypointId === null ? null : `template-waypoint-${selectedWaypointId}`
        }
      />
    </div>
  );
}
