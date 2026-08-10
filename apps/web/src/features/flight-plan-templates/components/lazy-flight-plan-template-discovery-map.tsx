'use client';

import dynamic from 'next/dynamic';

import { MapChunkBoundary } from '@web/components/shared/map-chunk-boundary';

import type { FlightPlanTemplateDiscoveryMapProps } from './flight-plan-template-discovery-map-canvas';

const DynamicDiscoveryMap = dynamic(
  () =>
    import('./flight-plan-template-discovery-map-canvas').then(
      (module) => module.FlightPlanTemplateDiscoveryMapCanvas,
    ),
  {
    loading: () => (
      <div
        aria-label="Đang tải bản đồ mẫu kế hoạch"
        className="grid h-72 animate-pulse place-items-center border bg-muted text-sm text-muted-foreground motion-reduce:animate-none"
        role="status"
      >
        Đang tải bản đồ...
      </div>
    ),
    ssr: false,
  },
);

export function LazyFlightPlanTemplateDiscoveryMap(props: FlightPlanTemplateDiscoveryMapProps) {
  return (
    <MapChunkBoundary fallbackClassName="grid h-72 place-items-center border bg-muted p-5">
      <DynamicDiscoveryMap {...props} />
    </MapChunkBoundary>
  );
}
