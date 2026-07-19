'use client';

import { LocateFixed, MapPin, MousePointer2, RefreshCw, Route } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { GeoJSONSource, Map as MapLibreMap, Marker as MapLibreMarker } from 'maplibre-gl';

import { loadMapLibre, type MapLibreModule } from './maplibre-loader';
import {
  getPointLabel,
  getRouteCoordinates,
  getRouteLineGeoJson,
  routeLayerId,
  routeSignature,
  routeSourceId,
  type EditableRoutePoint,
} from './route-geojson';

type MapInteractionMode = 'ADD_WAYPOINT' | 'SET_HOME' | null;

type RouteMapProps = Readonly<{
  fitInitialRoute: boolean;
  isEditable: boolean;
  interactionMode: MapInteractionMode;
  layoutVersion: number;
  onMapClick(longitude: number, latitude: number): void;
  onPointDragEnd(clientId: string, longitude: number, latitude: number): void;
  onSelectPoint(clientId: string): void;
  points: readonly EditableRoutePoint[];
  selectedClientId: string | null;
}>;

type MarkerRecord = Readonly<{
  element: HTMLButtonElement;
  marker: MapLibreMarker;
}>;

const defaultCenter: [number, number] = [108.2772, 16.0544];
const defaultStyleUrl = 'https://demotiles.maplibre.org/style.json';

function isCoordinate(point: EditableRoutePoint): boolean {
  return (
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude) &&
    point.latitude >= -90 &&
    point.latitude <= 90 &&
    point.longitude >= -180 &&
    point.longitude <= 180
  );
}

function createMarkerElement(): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'route-map-marker';
  return element;
}

function updateMarkerElement(
  element: HTMLButtonElement,
  point: EditableRoutePoint,
  index: number,
  selectedClientId: string | null,
): void {
  const label = getPointLabel(point, index);
  element.setAttribute('aria-label', `Select ${label}`);
  element.setAttribute('title', `Select ${label}`);
  element.dataset.pointType = point.type;
  element.dataset.selected = String(point.clientId === selectedClientId);
  element.textContent = point.type === 'HOME' ? 'H' : String(index);
}

export function RouteMap({
  fitInitialRoute,
  isEditable,
  interactionMode,
  layoutVersion,
  onMapClick,
  onPointDragEnd,
  onSelectPoint,
  points,
  selectedClientId,
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const mapLibreRef = useRef<MapLibreModule | null>(null);
  const markersRef = useRef(new Map<string, MarkerRecord>());
  const loadedRef = useRef(false);
  const routeWasFittedRef = useRef(false);
  const lastRouteSignatureRef = useRef<string | null>(null);
  const latestPropsRef = useRef({ interactionMode, onMapClick, onPointDragEnd, onSelectPoint });
  const [retryVersion, setRetryVersion] = useState(0);
  const [renderVersion, setRenderVersion] = useState(0);
  const [mapError, setMapError] = useState<string | null>(null);

  const styleUrl = process.env.NEXT_PUBLIC_MAP_STYLE_URL?.trim() || defaultStyleUrl;

  useEffect(() => {
    latestPropsRef.current = { interactionMode, onMapClick, onPointDragEnd, onSelectPoint };
  }, [interactionMode, onMapClick, onPointDragEnd, onSelectPoint]);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;

    let active = true;
    let map: MapLibreMap | null = null;
    let resizeObserver: ResizeObserver | undefined;
    const markers = markersRef.current;

    const initializeMap = async (): Promise<void> => {
      try {
        const mapLibre = await loadMapLibre();
        if (!active || containerRef.current === null) return;

        mapLibreRef.current = mapLibre;
        map = new mapLibre.Map({
          center: defaultCenter,
          container: containerRef.current,
          style: styleUrl,
          zoom: 5,
        });
        mapRef.current = map;
        const mapInstance = map;

        const onLoad = (): void => {
          if (!active) return;
          if (mapInstance.getSource(routeSourceId) === undefined) {
            mapInstance.addSource(routeSourceId, {
              data: getRouteLineGeoJson([]),
              type: 'geojson',
            });
          }
          if (mapInstance.getLayer(routeLayerId) === undefined) {
            mapInstance.addLayer({
              id: routeLayerId,
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: { 'line-color': '#2563eb', 'line-width': 4 },
              source: routeSourceId,
              type: 'line',
            });
          }
          loadedRef.current = true;
          setMapError(null);
          setRenderVersion((version) => version + 1);
        };
        const onError = (): void => {
          if (!active) return;
          setMapError('The map could not load. Check the map connection and try again.');
        };
        const onClick = (event: { lngLat: Readonly<{ lat: number; lng: number }> }): void => {
          const mode = latestPropsRef.current.interactionMode;
          if (mode === null) return;
          latestPropsRef.current.onMapClick(event.lngLat.lng, event.lngLat.lat);
        };

        mapInstance.on('load', onLoad);
        mapInstance.on('error', onError);
        mapInstance.on('click', onClick);
        mapInstance.addControl(new mapLibre.NavigationControl(), 'top-right');

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => mapInstance.resize());
          resizeObserver.observe(container);
        }

        return;
      } catch {
        if (active)
          setMapError('This browser cannot display the map. You can still edit the route below.');
      }
    };

    void initializeMap();

    return () => {
      active = false;
      resizeObserver?.disconnect();
      for (const { marker } of markers.values()) marker.remove();
      markers.clear();
      loadedRef.current = false;
      lastRouteSignatureRef.current = null;
      mapRef.current = null;
      map?.remove();
    };
  }, [retryVersion, styleUrl]);

  useEffect(() => {
    const map = mapRef.current;
    if (map === null || !loadedRef.current) return;
    const frame = requestAnimationFrame(() => map.resize());
    return () => cancelAnimationFrame(frame);
  }, [layoutVersion, renderVersion]);

  useEffect(() => {
    const map = mapRef.current;
    const mapLibre = mapLibreRef.current;
    if (map === null || mapLibre === null || !loadedRef.current) return;

    const validPoints = points.filter(isCoordinate);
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
        map.easeTo({ center: coordinates[0], duration: 0, zoom: 13 });
      } else {
        const bounds = coordinates.reduce(
          (currentBounds, coordinate) => currentBounds.extend(coordinate),
          new mapLibre.LngLatBounds(coordinates[0], coordinates[0]),
        );
        map.fitBounds(bounds, { duration: 0, maxZoom: 14, padding: 48 });
      }
      routeWasFittedRef.current = true;
    }
  }, [fitInitialRoute, isEditable, points, selectedClientId, renderVersion]);

  const cursorClassName = interactionMode === null ? '' : 'cursor-crosshair';
  const modeMessage =
    interactionMode === 'SET_HOME'
      ? 'Click the map to set Home Point.'
      : interactionMode === 'ADD_WAYPOINT'
        ? 'Click the map to add a waypoint.'
        : 'Select, drag, or use the route point controls.';

  return (
    <section aria-label="Route map" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <p className="flex items-center gap-2">
          {interactionMode === null ? (
            <MousePointer2 aria-hidden="true" className="size-4" />
          ) : (
            <MapPin aria-hidden="true" className="size-4" />
          )}
          {modeMessage}
        </p>
        <p className="flex items-center gap-2 text-xs">
          <Route aria-hidden="true" className="size-4" />
          Demo base map. Configure a production map style before deployment.
        </p>
      </div>
      <div className="relative min-h-80 overflow-hidden border bg-muted" role="application">
        <div className={`absolute inset-0 ${cursorClassName}`} ref={containerRef} />
        {mapError === null ? null : (
          <div className="absolute inset-0 z-10 grid place-items-center bg-background/95 p-5">
            <div className="max-w-md space-y-3 text-center">
              <p className="text-sm font-medium" role="alert">
                {mapError}
              </p>
              <button
                className="inline-flex h-10 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => {
                  routeWasFittedRef.current = false;
                  setMapError(null);
                  setRetryVersion((version) => version + 1);
                }}
                type="button"
              >
                <RefreshCw aria-hidden="true" className="size-4" />
                Retry map
              </button>
            </div>
          </div>
        )}
      </div>
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <LocateFixed aria-hidden="true" className="size-3" />
        Map position is only used when you set, add, or drag a route point.
      </p>
    </section>
  );
}
