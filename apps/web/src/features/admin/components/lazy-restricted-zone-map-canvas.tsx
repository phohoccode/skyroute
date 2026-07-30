'use client';

import dynamic from 'next/dynamic';

import { MapChunkBoundary } from '@web/components/shared/map-chunk-boundary';
import type { RestrictedZoneMapCanvasProps } from '@web/features/admin/components/restricted-zone-map-canvas';

export function RestrictedZoneMapLoading() {
  return (
    <div
      aria-label="Đang tải bản đồ khu vực hạn chế"
      className="motion-state-enter grid h-72 min-h-[20rem] animate-pulse place-items-center bg-muted text-sm text-muted-foreground motion-reduce:animate-none lg:h-full"
      role="status"
    >
      Đang tải bản đồ...
    </div>
  );
}

const DynamicRestrictedZoneMapCanvas = dynamic(
  () => import('./restricted-zone-map-canvas').then((module) => module.RestrictedZoneMapCanvas),
  { loading: RestrictedZoneMapLoading, ssr: false },
);

export function LazyRestrictedZoneMapCanvas(props: RestrictedZoneMapCanvasProps) {
  return (
    <MapChunkBoundary
      fallbackClassName="grid h-full min-h-[20rem] place-items-center bg-muted p-5"
      wrapperClassName="h-full min-h-0"
    >
      <DynamicRestrictedZoneMapCanvas {...props} />
    </MapChunkBoundary>
  );
}
