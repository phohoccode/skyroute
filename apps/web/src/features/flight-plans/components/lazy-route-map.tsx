'use client';

import dynamic from 'next/dynamic';

import { MapChunkBoundary } from '@web/components/shared/map-chunk-boundary';
import type { RouteMapProps } from '@web/features/flight-plans/components/route-map';

export function RouteMapLoading() {
  return (
    <div
      aria-label="Đang tải bản đồ lộ trình"
      className="motion-state-enter grid h-[clamp(20rem,55vh,36rem)] min-h-80 animate-pulse place-items-center border bg-muted text-sm text-muted-foreground motion-reduce:animate-none"
      role="status"
    >
      Đang tải bản đồ...
    </div>
  );
}

const DynamicRouteMap = dynamic(() => import('./route-map').then((module) => module.RouteMap), {
  loading: RouteMapLoading,
  ssr: false,
});

export function LazyRouteMap(props: RouteMapProps) {
  return (
    <MapChunkBoundary fallbackClassName="grid h-[clamp(20rem,55vh,36rem)] min-h-80 place-items-center border bg-muted p-5">
      <DynamicRouteMap {...props} />
    </MapChunkBoundary>
  );
}
