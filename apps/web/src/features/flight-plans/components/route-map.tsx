'use client';

import {
  AlertTriangle,
  LoaderCircle,
  LocateFixed,
  MapPin,
  RefreshCw,
  ShieldBan,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type {
  GeoJSONSource,
  LayerSpecification,
  Map as MapLibreMap,
  Marker as MapLibreMarker,
} from 'maplibre-gl';

import { loadMapLibre, type MapLibreModule } from '@web/lib/map/maplibre-loader';
import { getMapDebugMode, isMapDebugActive, recordMapDebug } from './route-map-debug';
import {
  getValidPositionCoordinates,
  mapGeolocationError,
  readGeolocationPermissionState,
  reportGeolocationDiagnostic,
  USER_LOCATION_MESSAGES,
  type GeolocationPermissionState,
} from './user-geolocation';
import { getFindingMessage, getFindingRecommendation } from '@web/content/vi/domain-messages';
import { getRestrictedZoneDataQualityLabel } from '@web/features/flight-plans/analysis-presentations';
import {
  getPointLabel,
  getRouteCoordinates,
  getRouteLineGeoJson,
  routeLayerId,
  routeSignature,
  routeSourceId,
  type EditableRoutePoint,
} from './route-geojson';
import type { UserLocationRequestSource, UserLocationResolution } from './route-map.types';
import {
  getEmptyRestrictedZoneGeoJson,
  getRestrictedZoneGeoJson,
  getSelectedSegmentGeoJson,
  getSelectedZoneGeoJson,
  getZoneBounds,
  restrictedZoneLabelLayerId,
  restrictedZoneOutlineLayerId,
  restrictedZoneProhibitedFillLayerId,
  restrictedZoneSelectedLayerId,
  restrictedZoneSelectedSegmentLayerId,
  restrictedZoneSelectedSegmentSourceId,
  restrictedZoneSourceId,
  restrictedZoneWarningFillLayerId,
} from './restricted-zone-map';
import type { RestrictedZoneAnalysisZone } from '../api/analysis-api';
import type { WeatherAnalysis } from '../api/analysis-api';
import { formatUiDateTime } from '@web/lib/date-time';
import { mapMotionDuration } from '@web/lib/motion';
import { StatusBadge } from '@web/components/status/status-badge';
import { getRestrictedZoneTypePresentation } from '@web/components/status/airspace-status-presentations';
import type { RestrictedZoneMapBounds } from '@web/features/restricted-zones/api/restricted-zone-map-api';
import { getSeverityPresentation } from '@web/components/status/severity-presentations';
import { isValidRouteCoordinate } from '../validation/route-coordinate';
import {
  DEFAULT_VIETNAM_MAP_CENTER,
  DEFAULT_VIETNAM_MAP_ZOOM,
  resolveMapStyleUrl,
} from '@web/lib/map/map-config';

type MapInteractionMode = 'ADD_WAYPOINT' | 'SET_HOME' | null;
type WeatherMapSample = Pick<
  WeatherAnalysis['samples'][number],
  'latitude' | 'longitude' | 'sampleKey' | 'windDirectionDegrees' | 'windSpeedMetersPerSecond'
>;
type WeatherMapPoint = WeatherMapSample & Readonly<{ latitude: number; longitude: number }>;
type TerrainFocusLocation = Readonly<{ latitude: number; longitude: number; sampleKey: string }>;
type BatteryFocusLocation = Readonly<{
  latitude: number;
  longitude: number;
  segmentType: 'OUTBOUND' | 'RETURN_HOME' | null;
  timelineKey: string;
}>;
export type RestrictedZoneMapDataState = 'EMPTY' | 'ERROR' | 'LOADING' | 'READY' | 'REFRESHING';
export const RESTRICTED_ZONE_VIEWPORT_SETTLE_MS = 250;
export type RouteMapProps = Readonly<{
  autoLocateUser?: boolean;
  fitInitialRoute: boolean;
  isEditable: boolean;
  interactionMode: MapInteractionMode;
  layoutVersion: number;
  onMapClick(longitude: number, latitude: number): void;
  onPointDragEnd(clientId: string, longitude: number, latitude: number): void;
  onRetryRestrictedZones?(): void;
  onViewportChange?(bounds: RestrictedZoneMapBounds): void;
  onUserLocationResolved?(
    longitude: number,
    latitude: number,
    source: UserLocationRequestSource,
  ): UserLocationResolution;
  onClearRestrictedZoneSelection?(): void;
  onSelectPoint(clientId: string): void;
  onSelectRestrictedZone?(zoneId: string, findingKey: string | null): void;
  onSelectBatteryTimeline?(timelineKey: string): void;
  onSelectWeatherSample?(sampleKey: string): void;
  points: readonly EditableRoutePoint[];
  selectedClientId: string | null;
  selectedRestrictedZoneId?: string | null;
  selectedRestrictedZoneFindingKey?: string | null;
  restrictedZoneScheduledAt?: string | null;
  restrictedZoneDataState?: RestrictedZoneMapDataState;
  restrictedZoneDataVersion?: string;
  restrictedZones?: readonly RestrictedZoneAnalysisZone[];
  selectedWeatherSampleKey?: string | null;
  selectedTerrainLocation?: TerrainFocusLocation | null;
  selectedBatteryLocation?: BatteryFocusLocation | null;
  toolbarActions?: ReactNode;
  weatherSamples?: readonly WeatherMapSample[];
}>;

type MarkerRecord = Readonly<{
  element: HTMLButtonElement;
  marker: MapLibreMarker;
}>;
type WeatherMarkerRecord = Readonly<{
  element: HTMLButtonElement;
  marker: MapLibreMarker;
}>;
type BasemapErrorKind = 'IMPORT' | 'NETWORK' | 'RESOURCE' | 'STYLE' | 'WEBGL';
type MapRenderState = 'ERROR' | 'LOADING' | 'READY';
type GeolocationState = Readonly<{
  message: string | null;
  status: 'ERROR' | 'IDLE' | 'LOCATING' | 'SUCCESS';
}>;

const prohibitedPatternImageId = 'restricted-zone-prohibited-pattern';
const warningPatternImageId = 'restricted-zone-warning-pattern';
const noopClearRestrictedZoneSelection = (): void => undefined;
const noopSelectRestrictedZone = (): void => undefined;
const noopSelectWeatherSample = (): void => undefined;
const noopSelectBatteryTimeline = (): void => undefined;
const noopViewportChange = (): void => undefined;
const noopRetryRestrictedZones = (): void => undefined;
const preserveUserLocation = (): UserLocationResolution => 'HOME_PRESERVED';
const geolocationOptions: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 30_000,
  timeout: 10_000,
};

function createUserLocationElement(): HTMLDivElement {
  const element = document.createElement('div');
  element.className =
    'size-4 rounded-full border-2 border-background bg-primary ring-4 ring-primary/25';
  element.setAttribute('aria-label', 'Vị trí hiện tại của bạn');
  element.setAttribute('title', 'Vị trí hiện tại của bạn');
  return element;
}

function basemapErrorMessage(kind: BasemapErrorKind): string {
  switch (kind) {
    case 'IMPORT':
      return 'Không thể khởi tạo bản đồ tương tác. Bạn vẫn có thể nhập tọa độ thủ công hoặc thử lại.';
    case 'NETWORK':
      return 'Không thể tải bản đồ nền khi thiết bị đang ngoại tuyến. Bạn vẫn có thể nhập tọa độ thủ công hoặc thử lại khi có mạng.';
    case 'RESOURCE':
      return 'Một phần dữ liệu bản đồ nền không tải được. Điểm lộ trình hiện tại vẫn được giữ và bạn có thể thử lại.';
    case 'STYLE':
      return 'Không thể tải bản đồ nền. Bạn vẫn có thể nhập tọa độ thủ công hoặc thử lại.';
    case 'WEBGL':
      return 'Trình duyệt hoặc thiết bị không hỗ trợ WebGL cần thiết cho bản đồ. Bạn vẫn có thể nhập tọa độ thủ công.';
  }
}

function reportBasemapError(kind: BasemapErrorKind): void {
  console.error('[SKYROUTE_BASEMAP_ERROR]', { kind });
}

function reportMapDiagnostic(
  event: string,
  map: MapLibreMap | null,
  container: HTMLDivElement | null,
): void {
  if (
    process.env.NODE_ENV !== 'development' ||
    process.env.NEXT_PUBLIC_DEBUG_FLIGHT_PLAN_WIZARD !== 'true'
  ) {
    return;
  }

  const canvas = map?.getCanvas();
  const containerBounds = container?.getBoundingClientRect();
  const canvasBounds = canvas?.getBoundingClientRect();
  console.info('[FP_ROUTE_MAP]', {
    canvas:
      canvasBounds === undefined
        ? null
        : { height: canvasBounds.height, width: canvasBounds.width },
    container:
      containerBounds === undefined
        ? null
        : { height: containerBounds.height, width: containerBounds.width },
    event,
    loaded: map?.loaded() ?? false,
    styleLoaded: map?.isStyleLoaded() ?? false,
    timestamp: new Date().toISOString(),
  });
}

function createMarkerElement(): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'route-map-marker';
  return element;
}

function createWeatherMarkerElement(): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'weather-map-marker';
  return element;
}

function createBatteryMarkerElement(): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'battery-map-marker';
  return element;
}

function isWeatherCoordinate(sample: WeatherMapSample): sample is WeatherMapPoint {
  return (
    sample.latitude !== null &&
    sample.longitude !== null &&
    sample.latitude >= -90 &&
    sample.latitude <= 90 &&
    sample.longitude >= -180 &&
    sample.longitude <= 180
  );
}

function updateWeatherMarkerElement(
  element: HTMLButtonElement,
  sample: WeatherMapSample,
  selectedSampleKey: string | null,
): void {
  const wind =
    sample.windSpeedMetersPerSecond === null
      ? 'không có tốc độ gió'
      : `gió ${sample.windSpeedMetersPerSecond.toFixed(1)} mét mỗi giây`;
  const direction =
    sample.windDirectionDegrees === null
      ? 'không có hướng gió'
      : `gió thổi từ hướng ${sample.windDirectionDegrees.toFixed(0)} độ`;
  element.setAttribute('aria-label', `Mẫu thời tiết: ${wind}; ${direction}`);
  element.setAttribute('title', `Mẫu thời tiết: ${wind}; ${direction}`);
  element.dataset.selected = String(sample.sampleKey === selectedSampleKey);
  element.textContent = sample.windDirectionDegrees === null ? 'WX' : '\u2191';
  element.style.transform =
    sample.windDirectionDegrees === null ? '' : `rotate(${sample.windDirectionDegrees + 180}deg)`;
}

function updateMarkerElement(
  element: HTMLButtonElement,
  point: EditableRoutePoint,
  index: number,
  selectedClientId: string | null,
): void {
  const label = getPointLabel(point, index);
  element.setAttribute('aria-label', `Chọn ${label}`);
  element.setAttribute('title', `Chọn ${label}`);
  element.dataset.pointType = point.type;
  element.dataset.selected = String(point.clientId === selectedClientId);
  element.textContent = point.type === 'HOME' ? 'H' : String(index);
}

function setGeoJsonSourceData(map: MapLibreMap, sourceId: string, data: unknown): void {
  const source = map.getSource(sourceId);
  if (source !== undefined && source.type === 'geojson') {
    (source as GeoJSONSource).setData(data as Parameters<GeoJSONSource['setData']>[0]);
    recordMapDebug('setDataCount', 'source.setData', { sourceId });
  }
}

function asGeoJsonData(data: unknown): Parameters<GeoJSONSource['setData']>[0] {
  return data as Parameters<GeoJSONSource['setData']>[0];
}

function createPatternImage(kind: 'PROHIBITED' | 'WARNING'): ImageData | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 8;
  const context = canvas.getContext('2d');
  if (context === null) return null;

  const image = context.createImageData(8, 8);
  const [red, green, blue] = kind === 'PROHIBITED' ? [127, 29, 29] : [146, 64, 14];
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      if ((x + y) % 5 > 1) continue;
      const offset = (y * 8 + x) * 4;
      image.data[offset] = red;
      image.data[offset + 1] = green;
      image.data[offset + 2] = blue;
      image.data[offset + 3] = 220;
    }
  }
  return image;
}

function registerPattern(
  map: MapLibreMap,
  imageId: string,
  kind: 'PROHIBITED' | 'WARNING',
): boolean {
  if (typeof map.hasImage !== 'function' || typeof map.addImage !== 'function') return false;
  if (map.hasImage(imageId)) return true;
  const image = createPatternImage(kind);
  if (image === null) return false;
  try {
    map.addImage(imageId, image, { pixelRatio: 1 });
    return true;
  } catch {
    return false;
  }
}

function getFirstBasemapSymbolLayerId(map: MapLibreMap): string | undefined {
  return map.getStyle().layers?.find((layer) => layer.type === 'symbol')?.id;
}

function addLayerBeforeBasemapLabels(
  map: MapLibreMap,
  layer: LayerSpecification,
  beforeId: string | undefined,
): void {
  map.addLayer(layer, beforeId);
  recordMapDebug('addLayerCount', 'layer.added', { layerId: layer.id });
}

function ensureRestrictedZoneLayers(map: MapLibreMap): void {
  const beforeBasemapLabels = getFirstBasemapSymbolLayerId(map);
  if (map.getSource(restrictedZoneSourceId) === undefined) {
    map.addSource(restrictedZoneSourceId, {
      data: asGeoJsonData(getEmptyRestrictedZoneGeoJson()),
      type: 'geojson',
    });
    recordMapDebug('addSourceCount', 'source.added', { sourceId: restrictedZoneSourceId });
  }
  if (map.getSource(restrictedZoneSelectedSegmentSourceId) === undefined) {
    map.addSource(restrictedZoneSelectedSegmentSourceId, {
      data: asGeoJsonData(getSelectedSegmentGeoJson([], undefined)),
      type: 'geojson',
    });
    recordMapDebug('addSourceCount', 'source.added', {
      sourceId: restrictedZoneSelectedSegmentSourceId,
    });
  }
  if (map.getSource('restricted-zone-selected') === undefined) {
    map.addSource('restricted-zone-selected', {
      data: asGeoJsonData(getEmptyRestrictedZoneGeoJson()),
      type: 'geojson',
    });
    recordMapDebug('addSourceCount', 'source.added', { sourceId: 'restricted-zone-selected' });
  }

  const prohibitedPatternAvailable = registerPattern(map, prohibitedPatternImageId, 'PROHIBITED');
  const warningPatternAvailable = registerPattern(map, warningPatternImageId, 'WARNING');
  if (map.getLayer(restrictedZoneProhibitedFillLayerId) === undefined) {
    addLayerBeforeBasemapLabels(
      map,
      {
        filter: ['==', ['get', 'type'], 'PROHIBITED'],
        id: restrictedZoneProhibitedFillLayerId,
        paint: {
          'fill-color': '#b91c1c',
          'fill-opacity': prohibitedPatternAvailable ? 0.22 : 0.34,
          ...(prohibitedPatternAvailable ? { 'fill-pattern': prohibitedPatternImageId } : {}),
        },
        source: restrictedZoneSourceId,
        type: 'fill',
      },
      beforeBasemapLabels,
    );
  }
  if (map.getLayer(restrictedZoneWarningFillLayerId) === undefined) {
    addLayerBeforeBasemapLabels(
      map,
      {
        filter: ['==', ['get', 'type'], 'WARNING'],
        id: restrictedZoneWarningFillLayerId,
        paint: {
          'fill-color': '#d97706',
          'fill-opacity': warningPatternAvailable ? 0.2 : 0.32,
          ...(warningPatternAvailable ? { 'fill-pattern': warningPatternImageId } : {}),
        },
        source: restrictedZoneSourceId,
        type: 'fill',
      },
      beforeBasemapLabels,
    );
  }
  if (map.getLayer(restrictedZoneOutlineLayerId) === undefined) {
    addLayerBeforeBasemapLabels(
      map,
      {
        id: restrictedZoneOutlineLayerId,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['case', ['==', ['get', 'type'], 'PROHIBITED'], '#7f1d1d', '#92400e'],
          'line-dasharray': [
            'case',
            ['==', ['get', 'type'], 'PROHIBITED'],
            ['literal', [2, 1]],
            ['literal', [1, 2]],
          ],
          'line-width': 2,
        },
        source: restrictedZoneSourceId,
        type: 'line',
      },
      beforeBasemapLabels,
    );
  }
  if (map.getLayer(restrictedZoneLabelLayerId) === undefined) {
    map.addLayer({
      id: restrictedZoneLabelLayerId,
      layout: {
        'text-field': ['get', 'label'],
        'text-max-width': 12,
        'text-size': 11,
      },
      paint: { 'text-color': '#111827', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
      source: restrictedZoneSourceId,
      type: 'symbol',
    });
    recordMapDebug('addLayerCount', 'layer.added', { layerId: restrictedZoneLabelLayerId });
  }
  if (getMapDebugMode() === 'HIDE_RESTRICTED_ZONES') {
    for (const layerId of [
      restrictedZoneProhibitedFillLayerId,
      restrictedZoneWarningFillLayerId,
      restrictedZoneOutlineLayerId,
      restrictedZoneLabelLayerId,
      restrictedZoneSelectedLayerId,
      restrictedZoneSelectedSegmentLayerId,
    ]) {
      if (map.getLayer(layerId) !== undefined) map.setLayoutProperty(layerId, 'visibility', 'none');
    }
  }
}

function ensureRestrictedZoneSelectionLayers(map: MapLibreMap): void {
  const beforeBasemapLabels = getFirstBasemapSymbolLayerId(map);
  if (map.getLayer(restrictedZoneSelectedLayerId) === undefined) {
    addLayerBeforeBasemapLabels(
      map,
      {
        id: restrictedZoneSelectedLayerId,
        paint: { 'line-color': '#111827', 'line-width': 4 },
        source: 'restricted-zone-selected',
        type: 'line',
      },
      beforeBasemapLabels,
    );
  }
  if (map.getLayer(restrictedZoneSelectedSegmentLayerId) === undefined) {
    addLayerBeforeBasemapLabels(
      map,
      {
        id: restrictedZoneSelectedSegmentLayerId,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#0f172a', 'line-dasharray': [1, 1], 'line-width': 6 },
        source: restrictedZoneSelectedSegmentSourceId,
        type: 'line',
      },
      beforeBasemapLabels,
    );
  }
}

export function RouteMap({
  autoLocateUser = false,
  fitInitialRoute,
  isEditable,
  interactionMode,
  layoutVersion,
  onMapClick,
  onPointDragEnd,
  onRetryRestrictedZones = noopRetryRestrictedZones,
  onViewportChange = noopViewportChange,
  onUserLocationResolved = preserveUserLocation,
  onClearRestrictedZoneSelection = noopClearRestrictedZoneSelection,
  onSelectPoint,
  onSelectRestrictedZone = noopSelectRestrictedZone,
  onSelectBatteryTimeline = noopSelectBatteryTimeline,
  onSelectWeatherSample = noopSelectWeatherSample,
  points,
  selectedClientId,
  selectedRestrictedZoneFindingKey = null,
  selectedRestrictedZoneId = null,
  restrictedZoneScheduledAt = null,
  restrictedZoneDataState = 'READY',
  restrictedZoneDataVersion = 'none',
  restrictedZones = [],
  selectedWeatherSampleKey = null,
  selectedTerrainLocation = null,
  selectedBatteryLocation = null,
  toolbarActions,
  weatherSamples = [],
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const mapLibreRef = useRef<MapLibreModule | null>(null);
  const markersRef = useRef(new Map<string, MarkerRecord>());
  const weatherMarkersRef = useRef(new Map<string, WeatherMarkerRecord>());
  const batteryMarkerRef = useRef<MarkerRecord | null>(null);
  const userLocationMarkerRef = useRef<MapLibreMarker | null>(null);
  const geolocationRequestRef = useRef(0);
  const geolocationPendingRef = useRef(false);
  const autoLocationAttemptedRef = useRef(false);
  const loadedRef = useRef(false);
  const routeWasFittedRef = useRef(false);
  const lastRouteSignatureRef = useRef<string | null>(null);
  const lastRestrictedZoneDataVersionRef = useRef<string | null>(null);
  const lastRestrictedZoneSelectionVersionRef = useRef<string | null>(null);
  const lastSelectedZoneIdRef = useRef<string | null>(null);
  const lastSelectedWeatherSampleKeyRef = useRef<string | null>(null);
  const latestPropsRef = useRef({
    interactionMode,
    onMapClick,
    onPointDragEnd,
    onViewportChange,
    onUserLocationResolved,
    onSelectPoint,
    onSelectRestrictedZone,
    onSelectBatteryTimeline,
    onSelectWeatherSample,
  });
  const [retryVersion, setRetryVersion] = useState(0);
  const [renderVersion, setRenderVersion] = useState(0);
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapRenderState, setMapRenderState] = useState<MapRenderState>('LOADING');
  const [geolocation, setGeolocation] = useState<GeolocationState>({
    message: null,
    status: 'IDLE',
  });

  useEffect(() => {
    recordMapDebug('routeMapMountCount', 'route-map.mounted');
    return () => recordMapDebug('routeMapUnmountCount', 'route-map.unmounted');
  }, []);

  const styleUrl = resolveMapStyleUrl(process.env.NEXT_PUBLIC_MAP_STYLE_URL);

  useEffect(() => {
    latestPropsRef.current = {
      interactionMode,
      onMapClick,
      onPointDragEnd,
      onViewportChange,
      onUserLocationResolved,
      onSelectPoint,
      onSelectRestrictedZone,
      onSelectBatteryTimeline,
      onSelectWeatherSample,
    };
  }, [
    interactionMode,
    onMapClick,
    onPointDragEnd,
    onViewportChange,
    onUserLocationResolved,
    onSelectPoint,
    onSelectRestrictedZone,
    onSelectBatteryTimeline,
    onSelectWeatherSample,
  ]);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;

    let active = true;
    let map: MapLibreMap | null = null;
    let resizeObserver: ResizeObserver | undefined;
    let onStyleLoad: (() => void) | null = null;
    let onError: (() => void) | null = null;
    let onMove: (() => void) | null = null;
    let onMoveEnd: (() => void) | null = null;
    let onZoom: (() => void) | null = null;
    let onZoomEnd: (() => void) | null = null;
    let viewportTimer: ReturnType<typeof setTimeout> | null = null;
    let onClick:
      | ((event: { lngLat: Readonly<{ lat: number; lng: number }>; point?: unknown }) => void)
      | null = null;
    const markers = markersRef.current;
    const weatherMarkers = weatherMarkersRef.current;

    const showMapError = (kind: BasemapErrorKind): void => {
      if (!active) return;
      reportBasemapError(kind);
      reportMapDiagnostic(`error:${kind.toLowerCase()}`, map, container);
      setMapError(basemapErrorMessage(kind));
      setMapRenderState('ERROR');
    };

    const initializeMap = async (): Promise<void> => {
      let mapLibre: MapLibreModule;
      try {
        mapLibre = await loadMapLibre();
      } catch {
        showMapError('IMPORT');
        return;
      }
      if (!active || containerRef.current === null) return;
      try {
        mapLibreRef.current = mapLibre;
        map = new mapLibre.Map({
          attributionControl: {},
          center: DEFAULT_VIETNAM_MAP_CENTER,
          container: containerRef.current,
          style: styleUrl,
          zoom: DEFAULT_VIETNAM_MAP_ZOOM,
        });
        mapRef.current = map;
        const mapInstance = map;
        const debugActive = isMapDebugActive();
        recordMapDebug('mapCreateCount', 'map.created');
        reportMapDiagnostic('initialized', mapInstance, container);

        const reportViewport = (): void => {
          const bounds = mapInstance.getBounds();
          const west = Math.max(-180, bounds.getWest());
          const east = Math.min(180, bounds.getEast());
          const south = Math.max(-90, bounds.getSouth());
          const north = Math.min(90, bounds.getNorth());
          latestPropsRef.current.onViewportChange(
            west < east && south < north
              ? { east, north, south, west }
              : { east: 180, north: 90, south: -90, west: -180 },
          );
        };
        const scheduleViewportReport = (): void => {
          recordMapDebug('moveEndEventCount', 'camera.moveend');
          if (viewportTimer !== null) clearTimeout(viewportTimer);
          viewportTimer = setTimeout(() => {
            viewportTimer = null;
            if (active) reportViewport();
          }, RESTRICTED_ZONE_VIEWPORT_SETTLE_MS);
        };

        onStyleLoad = (): void => {
          if (!active) return;
          try {
            recordMapDebug('styleLoadCount', 'style.loaded');
            ensureRestrictedZoneLayers(mapInstance);
            if (mapInstance.getSource(routeSourceId) === undefined) {
              mapInstance.addSource(routeSourceId, {
                data: getRouteLineGeoJson([]),
                type: 'geojson',
              });
              recordMapDebug('addSourceCount', 'source.added', { sourceId: routeSourceId });
            }
            if (mapInstance.getLayer(routeLayerId) === undefined) {
              addLayerBeforeBasemapLabels(
                mapInstance,
                {
                  id: routeLayerId,
                  layout: { 'line-cap': 'round', 'line-join': 'round' },
                  paint: { 'line-color': '#2563eb', 'line-width': 4 },
                  source: routeSourceId,
                  type: 'line',
                },
                getFirstBasemapSymbolLayerId(mapInstance),
              );
            }
            ensureRestrictedZoneSelectionLayers(mapInstance);
          } catch {
            showMapError('STYLE');
            return;
          }
          loadedRef.current = true;
          lastRestrictedZoneDataVersionRef.current = null;
          lastRestrictedZoneSelectionVersionRef.current = null;
          setMapError(null);
          setMapRenderState('READY');
          setRenderVersion((version) => version + 1);
          reportViewport();
          reportMapDiagnostic('style-ready', mapInstance, container);
        };
        onError = (): void => {
          showMapError(
            typeof navigator !== 'undefined' && navigator.onLine === false
              ? 'NETWORK'
              : loadedRef.current
                ? 'RESOURCE'
                : 'STYLE',
          );
        };
        onClick = (event: {
          lngLat: Readonly<{ lat: number; lng: number }>;
          point?: unknown;
        }): void => {
          const mode = latestPropsRef.current.interactionMode;
          if (mode !== null) {
            latestPropsRef.current.onMapClick(event.lngLat.lng, event.lngLat.lat);
            return;
          }
          if (event.point === undefined) return;
          const feature = mapInstance
            .queryRenderedFeatures(event.point as never, {
              layers: [
                restrictedZoneProhibitedFillLayerId,
                restrictedZoneWarningFillLayerId,
                restrictedZoneOutlineLayerId,
              ],
            })
            .find((candidate) => typeof candidate.properties?.zoneId === 'string');
          if (typeof feature?.properties?.zoneId === 'string') {
            latestPropsRef.current.onSelectRestrictedZone(feature.properties.zoneId, null);
          }
        };
        onMove = debugActive ? (): void => recordMapDebug('moveEventCount', 'camera.move') : null;
        onZoom = debugActive ? (): void => recordMapDebug('zoomEventCount', 'camera.zoom') : null;
        onZoomEnd = debugActive
          ? (): void => recordMapDebug('zoomEndEventCount', 'camera.zoomend')
          : null;
        onMoveEnd = scheduleViewportReport;

        mapInstance.on('style.load', onStyleLoad);
        mapInstance.on('error', onError);
        mapInstance.on('click', onClick);
        if (onMove !== null) mapInstance.on('move', onMove);
        mapInstance.on('moveend', onMoveEnd);
        if (onZoom !== null) mapInstance.on('zoom', onZoom);
        if (onZoomEnd !== null) mapInstance.on('zoomend', onZoomEnd);
        recordMapDebug('activeMoveEndListeners', 'listener.moveend.added');
        mapInstance.addControl(new mapLibre.NavigationControl(), 'top-right');

        if (typeof ResizeObserver !== 'undefined') {
          let observedWidth = container.clientWidth;
          let observedHeight = container.clientHeight;
          resizeObserver = new ResizeObserver(() => {
            const width = container.clientWidth;
            const height = container.clientHeight;
            if (width === observedWidth && height === observedHeight) return;
            observedWidth = width;
            observedHeight = height;
            recordMapDebug('resizeObserverCount', 'container.resize-observed');
            mapInstance.resize();
            recordMapDebug('mapResizeCount', 'map.resize');
            reportMapDiagnostic('resized', mapInstance, container);
          });
          resizeObserver.observe(container);
        }

        return;
      } catch {
        showMapError('WEBGL');
      }
    };

    void initializeMap();

    return () => {
      active = false;
      if (viewportTimer !== null) clearTimeout(viewportTimer);
      reportMapDiagnostic('cleanup', map, container);
      resizeObserver?.disconnect();
      for (const { marker } of markers.values()) marker.remove();
      markers.clear();
      for (const { marker } of weatherMarkers.values()) marker.remove();
      weatherMarkers.clear();
      batteryMarkerRef.current?.marker.remove();
      batteryMarkerRef.current = null;
      userLocationMarkerRef.current?.remove();
      userLocationMarkerRef.current = null;
      geolocationRequestRef.current += 1;
      geolocationPendingRef.current = false;
      loadedRef.current = false;
      lastRouteSignatureRef.current = null;
      lastRestrictedZoneDataVersionRef.current = null;
      lastRestrictedZoneSelectionVersionRef.current = null;
      lastSelectedZoneIdRef.current = null;
      lastSelectedWeatherSampleKeyRef.current = null;
      mapRef.current = null;
      if (map !== null && onStyleLoad !== null) map.off('style.load', onStyleLoad);
      if (map !== null && onError !== null) map.off('error', onError);
      if (map !== null && onClick !== null) map.off('click', onClick);
      if (map !== null && onMove !== null) map.off('move', onMove);
      if (map !== null && onMoveEnd !== null) map.off('moveend', onMoveEnd);
      if (map !== null && onZoom !== null) map.off('zoom', onZoom);
      if (map !== null && onZoomEnd !== null) map.off('zoomend', onZoomEnd);
      if (map !== null && onMoveEnd !== null) {
        recordMapDebug('activeMoveEndListeners', 'listener.moveend.removed', {}, -1);
      }
      if (map !== null) {
        map.remove();
        recordMapDebug('mapRemoveCount', 'map.removed');
      }
    };
  }, [retryVersion, styleUrl]);

  useEffect(() => {
    const map = mapRef.current;
    if (map === null || !loadedRef.current) return;
    const frame = requestAnimationFrame(() => {
      map.resize();
      recordMapDebug('mapResizeCount', 'map.resize', { source: 'layout-version' });
    });
    return () => cancelAnimationFrame(frame);
  }, [layoutVersion, renderVersion]);

  useEffect(() => {
    const map = mapRef.current;
    const mapLibre = mapLibreRef.current;
    if (map === null || mapLibre === null || !loadedRef.current) return;

    const validPoints = points.filter(isValidRouteCoordinate);
    const activeMarkerIds = new Set(validPoints.map((point) => point.clientId));
    for (const [clientId, record] of markersRef.current) {
      if (!activeMarkerIds.has(clientId)) {
        record.marker.remove();
        markersRef.current.delete(clientId);
      }
    }

    validPoints.forEach((point) => {
      const index = points.findIndex((candidate) => candidate.clientId === point.clientId);
      const existing = markersRef.current.get(point.clientId);
      if (existing !== undefined) {
        existing.marker.setLngLat([point.longitude, point.latitude]);
        existing.marker.setDraggable(isEditable);
        updateMarkerElement(existing.element, point, index, selectedClientId);
        return;
      }

      const element = createMarkerElement();
      const marker = new mapLibre.Marker({ draggable: isEditable, element })
        .setLngLat([point.longitude, point.latitude])
        .addTo(map);
      updateMarkerElement(element, point, index, selectedClientId);
      element.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        latestPropsRef.current.onSelectPoint(point.clientId);
      });
      marker.on('dragend', () => {
        const location = marker.getLngLat();
        latestPropsRef.current.onPointDragEnd(point.clientId, location.lng, location.lat);
      });
      markersRef.current.set(point.clientId, { element, marker });
    });

    const signature = routeSignature(points);
    if (lastRouteSignatureRef.current !== signature) {
      const source = map.getSource(routeSourceId);
      if (source !== undefined && source.type === 'geojson') {
        (source as GeoJSONSource).setData(getRouteLineGeoJson(points));
      }
      lastRouteSignatureRef.current = signature;
    }

    if (fitInitialRoute && !routeWasFittedRef.current && validPoints.length > 0) {
      const coordinates = getRouteCoordinates(points);
      if (coordinates.length === 1) {
        recordMapDebug('cameraMutationCount', 'camera.ease-to', { source: 'initial-route' });
        map.easeTo({ center: coordinates[0], duration: 0, zoom: 13 });
      } else {
        const bounds = coordinates.reduce(
          (currentBounds, coordinate) => currentBounds.extend(coordinate),
          new mapLibre.LngLatBounds(coordinates[0], coordinates[0]),
        );
        recordMapDebug('cameraMutationCount', 'camera.fit-bounds', { source: 'initial-route' });
        map.fitBounds(bounds, { duration: 0, maxZoom: 14, padding: 48 });
      }
      routeWasFittedRef.current = true;
    }
  }, [fitInitialRoute, isEditable, points, selectedClientId, renderVersion]);

  useEffect(() => {
    const map = mapRef.current;
    if (map === null || selectedClientId === null) return;
    const point = points.find((candidate) => candidate.clientId === selectedClientId);
    if (point === undefined || !isValidRouteCoordinate(point)) return;
    recordMapDebug('cameraMutationCount', 'camera.ease-to', { source: 'selected-point' });
    map.easeTo({
      center: [point.longitude, point.latitude],
      duration: mapMotionDuration(),
      zoom: Math.max(map.getZoom(), 12),
    });
  }, [points, selectedClientId]);

  useEffect(() => {
    const map = mapRef.current;
    const mapLibre = mapLibreRef.current;
    if (map === null || mapLibre === null || !loadedRef.current) return;

    const validSamples = weatherSamples.filter(isWeatherCoordinate);
    const activeSampleKeys = new Set(validSamples.map((sample) => sample.sampleKey));
    for (const [sampleKey, record] of weatherMarkersRef.current) {
      if (!activeSampleKeys.has(sampleKey)) {
        record.marker.remove();
        weatherMarkersRef.current.delete(sampleKey);
      }
    }

    validSamples.forEach((sample) => {
      const existing = weatherMarkersRef.current.get(sample.sampleKey);
      if (existing !== undefined) {
        existing.marker.setLngLat([sample.longitude, sample.latitude]);
        updateWeatherMarkerElement(existing.element, sample, selectedWeatherSampleKey);
        return;
      }

      const element = createWeatherMarkerElement();
      const marker = new mapLibre.Marker({ element })
        .setLngLat([sample.longitude, sample.latitude])
        .addTo(map);
      updateWeatherMarkerElement(element, sample, selectedWeatherSampleKey);
      element.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        latestPropsRef.current.onSelectWeatherSample(sample.sampleKey);
      });
      weatherMarkersRef.current.set(sample.sampleKey, { element, marker });
    });

    const selectedSample = validSamples.find(
      (sample) => sample.sampleKey === selectedWeatherSampleKey,
    );
    if (
      selectedSample === undefined ||
      lastSelectedWeatherSampleKeyRef.current === selectedSample.sampleKey
    ) {
      return;
    }
    recordMapDebug('cameraMutationCount', 'camera.ease-to', { source: 'weather-sample' });
    map.easeTo({
      center: [selectedSample.longitude, selectedSample.latitude],
      duration: mapMotionDuration(),
      zoom: Math.max(map.getZoom(), 12),
    });
    lastSelectedWeatherSampleKeyRef.current = selectedSample.sampleKey;
  }, [renderVersion, selectedWeatherSampleKey, weatherSamples]);

  useEffect(() => {
    const map = mapRef.current;
    if (map === null || !loadedRef.current || selectedTerrainLocation === null) return;
    recordMapDebug('cameraMutationCount', 'camera.ease-to', { source: 'terrain-sample' });
    map.easeTo({
      center: [selectedTerrainLocation.longitude, selectedTerrainLocation.latitude],
      duration: mapMotionDuration(),
      zoom: Math.max(map.getZoom(), 12),
    });
  }, [selectedTerrainLocation]);

  useEffect(() => {
    const map = mapRef.current;
    const mapLibre = mapLibreRef.current;
    if (map === null || mapLibre === null || !loadedRef.current) return;

    if (selectedBatteryLocation === null) {
      batteryMarkerRef.current?.marker.remove();
      batteryMarkerRef.current = null;
      return;
    }

    const label =
      selectedBatteryLocation.segmentType === 'RETURN_HOME'
        ? 'Sự kiện dòng thời gian pin đã chọn trên chặng quay về'
        : 'Sự kiện dòng thời gian pin đã chọn';
    const existing = batteryMarkerRef.current;
    if (existing === null) {
      const element = createBatteryMarkerElement();
      const marker = new mapLibre.Marker({ element })
        .setLngLat([selectedBatteryLocation.longitude, selectedBatteryLocation.latitude])
        .addTo(map);
      element.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const timelineKey = element.dataset.timelineKey;
        if (timelineKey !== undefined) latestPropsRef.current.onSelectBatteryTimeline(timelineKey);
      });
      batteryMarkerRef.current = { element, marker };
    } else {
      existing.marker.setLngLat([
        selectedBatteryLocation.longitude,
        selectedBatteryLocation.latitude,
      ]);
    }

    const record = batteryMarkerRef.current;
    if (record === null) return;
    record.element.dataset.timelineKey = selectedBatteryLocation.timelineKey;
    record.element.setAttribute('aria-label', label);
    record.element.setAttribute('title', label);
    record.element.textContent = selectedBatteryLocation.segmentType === 'RETURN_HOME' ? 'R' : 'B';
    recordMapDebug('cameraMutationCount', 'camera.ease-to', { source: 'battery-sample' });
    map.easeTo({
      center: [selectedBatteryLocation.longitude, selectedBatteryLocation.latitude],
      duration: mapMotionDuration(),
      zoom: Math.max(map.getZoom(), 12),
    });
  }, [renderVersion, selectedBatteryLocation]);

  const selectedZone = restrictedZones.find((zone) => zone.id === selectedRestrictedZoneId);
  const selectedFinding = selectedZone?.findings.find(
    (finding) => finding.key === selectedRestrictedZoneFindingKey,
  );

  useEffect(() => {
    const map = mapRef.current;
    if (map === null || !loadedRef.current) return;
    if (getMapDebugMode() === 'NO_SET_DATA') {
      recordMapDebug(
        'setDataCount',
        'source.setData.skipped',
        { sourceId: restrictedZoneSourceId },
        0,
      );
      return;
    }
    if (lastRestrictedZoneDataVersionRef.current === restrictedZoneDataVersion) {
      recordMapDebug(
        'setDataCount',
        'source.setData.skipped',
        { reason: 'unchanged-version', sourceId: restrictedZoneSourceId },
        0,
      );
      return;
    }
    setGeoJsonSourceData(map, restrictedZoneSourceId, getRestrictedZoneGeoJson(restrictedZones));
    lastRestrictedZoneDataVersionRef.current = restrictedZoneDataVersion;
  }, [renderVersion, restrictedZoneDataVersion, restrictedZones]);

  useEffect(() => {
    const map = mapRef.current;
    if (map === null || !loadedRef.current) return;
    if (getMapDebugMode() === 'NO_SET_DATA') {
      recordMapDebug(
        'setDataCount',
        'source.setData.skipped',
        { sourceId: 'restricted-zone-selected' },
        0,
      );
      return;
    }
    const selectionVersion = `${restrictedZoneDataVersion}:${selectedRestrictedZoneId ?? 'none'}`;
    if (lastRestrictedZoneSelectionVersionRef.current === selectionVersion) return;
    setGeoJsonSourceData(map, 'restricted-zone-selected', getSelectedZoneGeoJson(selectedZone));
    lastRestrictedZoneSelectionVersionRef.current = selectionVersion;
  }, [renderVersion, restrictedZoneDataVersion, selectedRestrictedZoneId, selectedZone]);

  useEffect(() => {
    const map = mapRef.current;
    if (map === null || !loadedRef.current) return;
    setGeoJsonSourceData(
      map,
      restrictedZoneSelectedSegmentSourceId,
      getSelectedSegmentGeoJson(points, selectedFinding),
    );
  }, [points, renderVersion, selectedFinding]);

  useEffect(() => {
    const map = mapRef.current;
    const mapLibre = mapLibreRef.current;
    if (
      map === null ||
      mapLibre === null ||
      !loadedRef.current ||
      selectedZone === undefined ||
      lastSelectedZoneIdRef.current === selectedZone.id
    ) {
      return;
    }
    const coordinates = getZoneBounds(selectedZone);
    const first = coordinates[0];
    if (first === undefined) return;
    const bounds = coordinates.reduce(
      (currentBounds, coordinate) => currentBounds.extend(coordinate),
      new mapLibre.LngLatBounds(first, first),
    );
    recordMapDebug('cameraMutationCount', 'camera.fit-bounds', { source: 'selected-zone' });
    map.fitBounds(bounds, { duration: 0, maxZoom: 14, padding: 48 });
    lastSelectedZoneIdRef.current = selectedZone.id;
  }, [renderVersion, selectedZone]);

  const locateUser = useCallback(
    (
      source: UserLocationRequestSource,
      knownPermissionState?: GeolocationPermissionState,
    ): void => {
      if (geolocationPendingRef.current) return;
      if (typeof navigator === 'undefined' || navigator.geolocation === undefined) {
        setGeolocation({
          message: USER_LOCATION_MESSAGES.unsupported,
          status: 'ERROR',
        });
        return;
      }
      if (globalThis.isSecureContext === false) {
        setGeolocation({
          message: USER_LOCATION_MESSAGES['insecure-context'],
          status: 'ERROR',
        });
        reportGeolocationDiagnostic('error', {
          permissionState: 'unavailable',
          secureContext: false,
        });
        return;
      }
      const map = mapRef.current;
      if (map === null || !loadedRef.current) {
        setGeolocation({
          message: 'Bản đồ chưa sẵn sàng. Hãy đợi bản đồ tải xong rồi thử lại.',
          status: 'ERROR',
        });
        return;
      }

      const requestId = geolocationRequestRef.current + 1;
      geolocationRequestRef.current = requestId;
      geolocationPendingRef.current = true;
      setGeolocation({ message: 'Đang xác định vị trí của bạn…', status: 'LOCATING' });
      void (async () => {
        const permissionState = knownPermissionState ?? (await readGeolocationPermissionState());
        if (geolocationRequestRef.current !== requestId) return;
        if (permissionState === 'denied') {
          geolocationPendingRef.current = false;
          setGeolocation({
            message: USER_LOCATION_MESSAGES['permission-denied'],
            status: 'ERROR',
          });
          reportGeolocationDiagnostic('error', {
            errorCode: 1,
            permissionState,
            secureContext: true,
          });
          return;
        }
        reportGeolocationDiagnostic('request', { permissionState, secureContext: true });
        try {
          navigator.geolocation.getCurrentPosition(
            (position) => {
              if (geolocationRequestRef.current !== requestId) return;
              geolocationPendingRef.current = false;
              const activeMap = mapRef.current;
              const mapLibre = mapLibreRef.current;
              if (activeMap === null || mapLibre === null || !loadedRef.current) {
                setGeolocation({
                  message: USER_LOCATION_MESSAGES['map-unavailable'],
                  status: 'ERROR',
                });
                return;
              }
              const coordinates = getValidPositionCoordinates(position);
              if (coordinates === null) {
                setGeolocation({ message: USER_LOCATION_MESSAGES.unknown, status: 'ERROR' });
                return;
              }
              try {
                if (userLocationMarkerRef.current === null) {
                  userLocationMarkerRef.current = new mapLibre.Marker({
                    element: createUserLocationElement(),
                  })
                    .setLngLat(coordinates)
                    .addTo(activeMap);
                } else {
                  userLocationMarkerRef.current.setLngLat(coordinates);
                }
                recordMapDebug('cameraMutationCount', 'camera.ease-to', {
                  source: 'user-location',
                });
                activeMap.easeTo({
                  center: coordinates,
                  duration: mapMotionDuration(),
                  zoom: Math.max(activeMap.getZoom(), 15),
                });
              } catch {
                setGeolocation({
                  message: USER_LOCATION_MESSAGES['map-unavailable'],
                  status: 'ERROR',
                });
                return;
              }
              reportGeolocationDiagnostic('success', {
                permissionState,
                secureContext: true,
              });
              const resolution = latestPropsRef.current.onUserLocationResolved(
                coordinates[0],
                coordinates[1],
                source,
              );
              setGeolocation({
                message:
                  resolution === 'HOME_CREATED'
                    ? 'Đã dùng vị trí hiện tại làm điểm xuất phát.'
                    : resolution === 'HOME_REPLACEMENT_PENDING'
                      ? 'Đã xác định vị trí. Hãy xác nhận trước khi thay điểm xuất phát.'
                      : 'Đã xác định vị trí. Điểm xuất phát hiện tại được giữ nguyên.',
                status: 'SUCCESS',
              });
            },
            (error) => {
              if (geolocationRequestRef.current !== requestId) return;
              geolocationPendingRef.current = false;
              const mappedError = mapGeolocationError(error);
              reportGeolocationDiagnostic('error', {
                browserMessage: error.message,
                errorCode: error.code,
                permissionState,
                secureContext: true,
              });
              setGeolocation({ message: mappedError.message, status: 'ERROR' });
            },
            geolocationOptions,
          );
        } catch {
          geolocationPendingRef.current = false;
          setGeolocation({ message: USER_LOCATION_MESSAGES.unknown, status: 'ERROR' });
        }
      })();
    },
    [],
  );

  useEffect(() => {
    if (
      !autoLocateUser ||
      autoLocationAttemptedRef.current ||
      mapRef.current === null ||
      !loadedRef.current
    ) {
      return;
    }
    autoLocationAttemptedRef.current = true;
    const requestGeneration = geolocationRequestRef.current;
    void readGeolocationPermissionState().then((permissionState) => {
      if (geolocationRequestRef.current !== requestGeneration) return;
      if (permissionState === 'granted' || permissionState === 'prompt') {
        locateUser('AUTO', permissionState);
        return;
      }
      if (permissionState === 'denied') {
        setGeolocation({
          message: USER_LOCATION_MESSAGES['permission-denied'],
          status: 'ERROR',
        });
      }
    });
  }, [autoLocateUser, locateUser, renderVersion]);

  const modeMessage =
    interactionMode === 'SET_HOME'
      ? 'Nhấp bản đồ để đặt điểm xuất phát.'
      : interactionMode === 'ADD_WAYPOINT'
        ? 'Nhấp bản đồ để thêm điểm hành trình.'
        : null;
  const hasHome = points.some((point) => point.type === 'HOME');
  const locationActionLabel = hasHome
    ? 'Dùng vị trí hiện tại thay điểm xuất phát'
    : 'Dùng vị trí của tôi làm điểm xuất phát';
  const hideDebugOverlays = getMapDebugMode() === 'HIDE_OVERLAYS';

  return (
    <section aria-label="Bản đồ lộ trình" className="space-y-3">
      {hideDebugOverlays ? null : (
        <div className="flex flex-wrap items-center justify-end gap-2 text-sm text-muted-foreground pt-1">
          {modeMessage === null ? null : (
            <p className="mr-auto flex items-center gap-2" role="status">
              <MapPin aria-hidden="true" className="size-4" />
              {modeMessage}
            </p>
          )}
          <div
            className="flex flex-wrap items-center justify-end gap-2"
            data-testid="route-map-toolbar"
          >
            <button
              aria-busy={geolocation.status === 'LOCATING'}
              aria-label={
                geolocation.status === 'LOCATING' ? 'Đang xác định vị trí' : locationActionLabel
              }
              className="motion-action inline-flex min-h-11 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-wait disabled:opacity-60"
              disabled={geolocation.status === 'LOCATING' || mapError !== null}
              onClick={() => locateUser('USER')}
              title={locationActionLabel}
              type="button"
            >
              {geolocation.status === 'LOCATING' ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <LocateFixed aria-hidden="true" className="size-4" />
              )}
              {geolocation.status === 'LOCATING' ? 'Đang xác định vị trí' : locationActionLabel}
            </button>
            {toolbarActions}
          </div>
        </div>
      )}
      <div
        aria-describedby="route-map-keyboard-help"
        className="route-map-canvas-frame relative h-[clamp(20rem,55vh,36rem)] min-h-80 overflow-hidden border bg-muted"
        data-interaction-active={interactionMode === null ? undefined : true}
        data-map-state={mapRenderState}
        role="application"
      >
        <div
          className="route-map-canvas-host"
          data-testid="route-map-canvas-host"
          ref={containerRef}
        />
        <details
          className="absolute left-3 top-3 z-10 max-w-64 border bg-background/95 p-2 text-xs"
          open
        >
          <summary className="cursor-pointer font-medium">Chú giải bản đồ</summary>
          <ul className="mt-2 space-y-2" aria-label="Chú giải khu vực hạn chế">
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="border-2 border-dashed border-destructive px-1">
                |||
              </span>{' '}
              <StatusBadge presentation={getRestrictedZoneTypePresentation('PROHIBITED')} />
            </li>
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="border border-dotted border-warning px-1">
                |||
              </span>{' '}
              <StatusBadge presentation={getRestrictedZoneTypePresentation('WARNING')} />
            </li>
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="border-b-4 border-primary w-5" /> Lộ trình
            </li>
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="route-map-marker scale-75">
                H
              </span>{' '}
              Điểm xuất phát
            </li>
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="weather-map-marker shrink-0 scale-75">
                {'\u2191'}
              </span>{' '}
              Mẫu thời tiết; nội dung cho biết hướng gió được báo cáo
            </li>
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="battery-map-marker scale-75">
                B
              </span>{' '}
              Sự kiện dòng thời gian pin đã chọn
            </li>
          </ul>
        </details>
        {selectedZone === undefined ? null : (
          <aside
            aria-label="Chi tiết khu vực hạn chế"
            className="absolute bottom-3 left-3 z-10 max-h-[calc(100%-7rem)] max-w-sm overflow-y-auto border bg-background/95 p-3 text-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="flex gap-2 font-medium">
                {selectedZone.type === 'PROHIBITED' ? (
                  <ShieldBan aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                ) : (
                  <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                )}
                {selectedZone.name}
              </p>
              <button
                aria-label="Đóng chi tiết khu vực hạn chế"
                className="inline-flex size-11 items-center justify-center border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={onClearRestrictedZoneSelection}
                type="button"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <StatusBadge presentation={getRestrictedZoneTypePresentation(selectedZone.type)} />
              <StatusBadge presentation={getSeverityPresentation(selectedZone.severity)} />
            </div>
            <p className="mt-1 text-muted-foreground">
              Nguồn: {selectedZone.source.name} v{selectedZone.source.version}; có hiệu lực từ{' '}
              {formatUiDateTime(selectedZone.validity.from)}
              {selectedZone.validity.until === null
                ? '.'
                : ` đến ${formatUiDateTime(selectedZone.validity.until)}.`}
            </p>
            <p className="mt-1 text-muted-foreground">
              Dự kiến vào{' '}
              {restrictedZoneScheduledAt === null
                ? 'thời gian bay đã phân tích'
                : formatUiDateTime(restrictedZoneScheduledAt)}
              . Lấy lúc {formatUiDateTime(selectedZone.freshness.fetchedAt)}; chất lượng dữ liệu:{' '}
              {getRestrictedZoneDataQualityLabel(selectedZone.dataQuality)}.
            </p>
            {selectedZone.source.reference === null ? null : (
              <p className="mt-1 text-muted-foreground">
                Tham chiếu nguồn: {selectedZone.source.reference}
              </p>
            )}
            {selectedFinding === undefined ? null : (
              <div className="mt-3 border-t pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge
                    presentation={getSeverityPresentation(
                      selectedFinding.isBlocker ? 'BLOCKING' : selectedFinding.severity,
                    )}
                  />
                  <p>{getFindingMessage(selectedFinding.code, selectedFinding.code)}</p>
                </div>
                <p className="mt-1 text-muted-foreground">
                  {selectedFinding.relationship === 'INTERSECTION'
                    ? 'Giao cắt lộ trình'
                    : 'Khoảng cách gần'}
                  {selectedFinding.distanceMeters === null
                    ? ''
                    : `, ${selectedFinding.distanceMeters.toFixed(1)} m`}
                  .
                </p>
                <p className="mt-1 text-muted-foreground">
                  {selectedFinding.segment?.isReturnHome
                    ? 'Quay về điểm xuất phát'
                    : selectedFinding.segment === null
                      ? 'Không có bối cảnh lộ trình'
                      : `Chặng ${selectedFinding.segment.index + 1}`}
                </p>
                {selectedFinding.recommendation === null ? null : (
                  <p className="mt-1">
                    {getFindingRecommendation(selectedFinding.code, selectedFinding.recommendation)}
                  </p>
                )}
              </div>
            )}
          </aside>
        )}
        {mapRenderState === 'LOADING' ? (
          <div
            className="pointer-events-none absolute inset-0 z-10 grid place-items-center bg-background/80 p-5"
            role="status"
          >
            <p className="flex items-center gap-2 text-sm font-medium">
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              Đang tải bản đồ...
            </p>
          </div>
        ) : null}
        {mapError === null ? null : (
          <div className="absolute inset-0 z-10 grid place-items-center bg-background/95 p-5">
            <div className="max-w-md space-y-3 text-center">
              <p className="text-sm font-medium" role="alert">
                {mapError}
              </p>
              <button
                className="motion-action inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => {
                  routeWasFittedRef.current = false;
                  setMapError(null);
                  setMapRenderState('LOADING');
                  setRetryVersion((version) => version + 1);
                }}
                type="button"
              >
                <RefreshCw aria-hidden="true" className="size-4" />
                Thử tải lại bản đồ
              </button>
            </div>
          </div>
        )}
      </div>
      {hideDebugOverlays ? null : restrictedZoneDataState === 'ERROR' ? (
        <div
          className="motion-feedback-enter flex flex-wrap items-center justify-between gap-3 border-l-2 border-destructive bg-destructive/5 px-3 py-2 text-sm"
          role="alert"
        >
          <p className="flex min-w-0 items-start gap-2">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              {restrictedZones.length > 0
                ? 'Không thể cập nhật dữ liệu khu vực hạn chế. Bản đồ đang hiển thị dữ liệu tải gần nhất.'
                : 'Không thể tải dữ liệu khu vực hạn chế. Bản đồ đang ở trạng thái dữ liệu chưa đầy đủ.'}
            </span>
          </p>
          <button
            className="motion-action inline-flex min-h-11 shrink-0 items-center justify-center gap-2 border bg-background px-3 font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={onRetryRestrictedZones}
            type="button"
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            Thử lại
          </button>
        </div>
      ) : restrictedZoneDataState === 'LOADING' || restrictedZoneDataState === 'REFRESHING' ? (
        <p
          aria-live="polite"
          className="flex items-center gap-2 text-sm text-muted-foreground"
          role="status"
        >
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          {restrictedZoneDataState === 'LOADING'
            ? 'Đang tải khu vực hạn chế...'
            : 'Đang cập nhật khu vực hạn chế...'}
        </p>
      ) : restrictedZoneDataState === 'EMPTY' ? (
        <p className="text-sm text-muted-foreground" role="status">
          Không có khu vực hạn chế đang áp dụng trong vùng bản đồ này vào thời gian dự kiến.
        </p>
      ) : null}
      {geolocation.message === null ? null : geolocation.status === 'ERROR' ? (
        <div
          className="motion-feedback-enter flex flex-wrap items-center justify-between gap-3 border-l-2 border-destructive bg-destructive/5 px-3 py-2 text-sm"
          role="alert"
        >
          <p className="flex min-w-0 items-start gap-2">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{geolocation.message}</span>
          </p>
          <button
            className="motion-action inline-flex min-h-11 shrink-0 items-center justify-center gap-2 border bg-background px-3 font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => locateUser('USER')}
            type="button"
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            Thử lại
          </button>
        </div>
      ) : (
        <p aria-live="polite" className="text-sm text-muted-foreground" role="status">
          {geolocation.message}
        </p>
      )}
      <p className="sr-only" id="route-map-keyboard-help">
        Dùng các nút phía trên để chọn điểm trên bản đồ. Bạn cũng có thể nhập tọa độ thủ công trong
        bảng điểm hành trình.
      </p>
    </section>
  );
}
