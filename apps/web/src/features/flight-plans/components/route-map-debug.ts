'use client';

export const mapDebugModes = [
  'NORMAL',
  'NO_API',
  'NO_SET_DATA',
  'HIDE_RESTRICTED_ZONES',
  'HIDE_OVERLAYS',
] as const;

export type MapDebugMode = (typeof mapDebugModes)[number];

export type MapDebugCounter =
  | 'activeMoveEndListeners'
  | 'activeRestrictedZoneConsumers'
  | 'addLayerCount'
  | 'addSourceCount'
  | 'cameraMutationCount'
  | 'mapCreateCount'
  | 'mapRemoveCount'
  | 'mapResizeCount'
  | 'moveEndEventCount'
  | 'moveEventCount'
  | 'removeLayerCount'
  | 'removeSourceCount'
  | 'requestAbortCount'
  | 'requestErrorCount'
  | 'requestStartCount'
  | 'requestSuccessCount'
  | 'resizeObserverCount'
  | 'routeMapMountCount'
  | 'routeMapUnmountCount'
  | 'setDataCount'
  | 'styleLoadCount'
  | 'zoomEndEventCount'
  | 'zoomEventCount';

type MapDebugDetail = Readonly<Record<string, boolean | number | string | null>>;

export type MapDebugEvent = Readonly<{
  detail: MapDebugDetail;
  timestamp: string;
  type: string;
}>;

export type MapDebugState = {
  counters: Record<MapDebugCounter, number>;
  events: MapDebugEvent[];
  mode: MapDebugMode;
};

declare global {
  interface Window {
    __SKYROUTE_MAP_DEBUG__?: Partial<MapDebugState>;
  }
}

const counterNames: readonly MapDebugCounter[] = [
  'activeMoveEndListeners',
  'activeRestrictedZoneConsumers',
  'addLayerCount',
  'addSourceCount',
  'cameraMutationCount',
  'mapCreateCount',
  'mapRemoveCount',
  'mapResizeCount',
  'moveEndEventCount',
  'moveEventCount',
  'removeLayerCount',
  'removeSourceCount',
  'requestAbortCount',
  'requestErrorCount',
  'requestStartCount',
  'requestSuccessCount',
  'resizeObserverCount',
  'routeMapMountCount',
  'routeMapUnmountCount',
  'setDataCount',
  'styleLoadCount',
  'zoomEndEventCount',
  'zoomEventCount',
];

export function isMapDebugActive(): boolean {
  return (
    typeof window !== 'undefined' &&
    process.env.NODE_ENV === 'development' &&
    process.env.NEXT_PUBLIC_MAP_DEBUG === '1'
  );
}

function createCounters(
  existing?: Partial<Record<MapDebugCounter, number>>,
): Record<MapDebugCounter, number> {
  return Object.fromEntries(counterNames.map((name) => [name, existing?.[name] ?? 0])) as Record<
    MapDebugCounter,
    number
  >;
}

export function getMapDebugState(): MapDebugState | null {
  if (!isMapDebugActive()) return null;
  const existing = window.__SKYROUTE_MAP_DEBUG__;
  const mode = mapDebugModes.includes(existing?.mode as MapDebugMode)
    ? (existing?.mode as MapDebugMode)
    : 'NORMAL';
  const state: MapDebugState = {
    counters: createCounters(existing?.counters),
    events: existing?.events ?? [],
    mode,
  };
  window.__SKYROUTE_MAP_DEBUG__ = state;
  return state;
}

export function getMapDebugMode(): MapDebugMode {
  return getMapDebugState()?.mode ?? 'NORMAL';
}

export function hashMapDebugValue(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function recordMapDebug(
  counter: MapDebugCounter,
  type: string,
  detail: MapDebugDetail = {},
  delta = 1,
): void {
  const state = getMapDebugState();
  if (state === null) return;
  state.counters[counter] = Math.max(0, state.counters[counter] + delta);
  if (type === 'camera.move' || type === 'camera.zoom') return;
  const event: MapDebugEvent = {
    detail,
    timestamp: new Date().toISOString(),
    type,
  };
  state.events.push(event);
  if (state.events.length > 500) state.events.splice(0, state.events.length - 500);
  console.info('[SKYROUTE_MAP_DEBUG]', event);
}

export function recordMapDebugEvent(type: string, detail: MapDebugDetail = {}): void {
  const state = getMapDebugState();
  if (state === null) return;
  const event: MapDebugEvent = {
    detail,
    timestamp: new Date().toISOString(),
    type,
  };
  state.events.push(event);
  if (state.events.length > 500) state.events.splice(0, state.events.length - 500);
  console.info('[SKYROUTE_MAP_DEBUG]', event);
}
