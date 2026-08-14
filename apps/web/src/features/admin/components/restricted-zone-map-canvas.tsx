'use client';

import { RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import {
  TerraDraw,
  TerraDrawPolygonMode,
  TerraDrawSelectMode,
  ValidateNotSelfIntersecting,
  type GeoJSONStoreFeatures,
} from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';

import type { RestrictedZoneGeometry } from '@web/features/admin/api/admin-api';
import { buttonClass } from '@web/features/admin/components/admin-ui';
import {
  allCoordinates,
  editableToGeometry,
  geometryFingerprint,
  geometryToEditable,
  midpointForEdge,
  openRing,
  polygonIndexesAtCoordinate,
  polygonHasHoles,
  RESTRICTED_ZONE_COORDINATE_PRECISION,
  translatePolygon,
} from '@web/features/admin/components/geometry-editor/geometry-utils';
import type {
  GeometryEditorChange,
  GeometryEditorMode,
  LngLatCoordinate,
} from '@web/features/admin/components/geometry-editor/geometry.types';
import { loadMapLibre } from '@web/lib/map/maplibre-loader';
import {
  normalizeNullableNumericStyleProperties,
  resolveMapStyleUrl,
} from '@web/lib/map/map-config';

const sourceId = 'admin-restricted-zone-static-geometry';
const fillLayerId = 'admin-restricted-zone-static-fill';
const lineLayerId = 'admin-restricted-zone-static-outline';
const featureIndexProperty = 'editorPolygonIndex';
const terraDrawPointLayerId = 'restricted-zone-editor-point';

type EditorFeature = GeoJSONStoreFeatures & {
  geometry: { type: 'Polygon'; coordinates: number[][][] };
  properties: Record<string, unknown>;
};

export type RestrictedZoneMapController = Readonly<{
  completePolygon(): void;
  fitGeometry(): void;
  focusVertex(polygonIndex: number, vertexIndex: number): void;
}>;

export type RestrictedZoneMapCanvasProps = Readonly<{
  geometry: RestrictedZoneGeometry | null;
  mode?: GeometryEditorMode;
  onCanCompleteChange?(canComplete: boolean): void;
  onChange?(geometry: RestrictedZoneGeometry | null, change: GeometryEditorChange): void;
  onControllerChange?(controller: RestrictedZoneMapController | null): void;
  onModeResolved?(mode: GeometryEditorMode): void;
  onSelectPolygon?(polygonIndex: number | null): void;
  onSelectVertex?(polygonIndex: number, vertexIndex: number | null): void;
  readOnly: boolean;
  selectedPolygonIndex?: number | null;
}>;

function isEditorFeature(feature: GeoJSONStoreFeatures): feature is EditorFeature {
  return (
    feature.geometry.type === 'Polygon' &&
    feature.properties.mode === 'polygon' &&
    feature.properties.midPoint !== true &&
    feature.properties.selectionPoint !== true &&
    feature.properties.coordinatePoint !== true &&
    feature.properties.closingPoint !== true &&
    feature.properties.snappingPoint !== true
  );
}

function polygonIndex(feature: EditorFeature): number | null {
  const value = feature.properties[featureIndexProperty];
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

function staticGeometry(
  geometry: RestrictedZoneGeometry | null,
  readOnly: boolean,
  selectedPolygonIndex: number | null,
): GeoJSON.FeatureCollection {
  if (geometry === null) return { type: 'FeatureCollection', features: [] };
  const polygons = geometryToEditable(geometry);
  const indexedPolygons = polygons
    .map((polygon, index) => ({ index, polygon }))
    .filter(({ polygon }) => readOnly || polygonHasHoles(polygon));
  return {
    type: 'FeatureCollection',
    features: indexedPolygons.map(({ index, polygon }) => ({
      type: 'Feature',
      properties: {
        preservedHoles: polygonHasHoles(polygon),
        polygonIndex: index,
        selected: !readOnly && index === selectedPolygonIndex,
      },
      geometry: { type: 'Polygon', coordinates: polygon as unknown as number[][][] },
    })),
  };
}

function geometryFromDraw(
  draw: TerraDraw,
  fallback: RestrictedZoneGeometry | null,
  drawingPolygonIndex: number | null,
): RestrictedZoneGeometry | null {
  const polygons = [...geometryToEditable(fallback)];
  for (const feature of draw.getSnapshot().filter(isEditorFeature)) {
    const index = polygonIndex(feature) ?? drawingPolygonIndex;
    if (index === null) continue;
    polygons[index] = feature.geometry.coordinates as never;
  }
  return editableToGeometry(polygons.filter((polygon) => polygon !== undefined));
}

function editableFeatures(draw: TerraDraw): EditorFeature[] {
  return draw.getSnapshot().filter(isEditorFeature);
}

function setStaticSource(
  map: MapLibreMap,
  geometry: RestrictedZoneGeometry | null,
  readOnly: boolean,
  selectedPolygonIndex: number | null,
) {
  const source = map.getSource(sourceId) as GeoJSONSource | undefined;
  source?.setData(staticGeometry(geometry, readOnly, selectedPolygonIndex));
}

type PolygonDragSession = {
  currentGeometry: RestrictedZoneGeometry | null;
  dragPanWasEnabled: boolean;
  moved: boolean;
  originGeometry: RestrictedZoneGeometry | null;
  pointerId: number;
  polygonIndex: number;
  start: LngLatCoordinate;
};

function coordinateFromPointer(map: MapLibreMap, event: PointerEvent): LngLatCoordinate {
  const bounds = map.getCanvas().getBoundingClientRect();
  const coordinate = map.unproject([event.clientX - bounds.left, event.clientY - bounds.top]);
  return [coordinate.lng, coordinate.lat];
}

function closestEditableHandle(
  map: MapLibreMap,
  event: PointerEvent,
  polygon: ReturnType<typeof geometryToEditable>[number],
  pointerDistance = 12,
): Readonly<{ type: 'midpoint' | 'vertex'; vertexIndex: number | null }> | null {
  if (polygonHasHoles(polygon)) return null;
  const outer = openRing(polygon[0] ?? []);
  const bounds = map.getCanvas().getBoundingClientRect();
  const pointer = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  let closest: Readonly<{
    distance: number;
    type: 'midpoint' | 'vertex';
    vertexIndex: number | null;
  }> | null = null;
  const consider = (
    coordinate: LngLatCoordinate | null,
    type: 'midpoint' | 'vertex',
    vertexIndex: number | null,
  ) => {
    if (coordinate === null) return;
    const projected = map.project([coordinate[0], coordinate[1]]);
    const distance = Math.hypot(projected.x - pointer.x, projected.y - pointer.y);
    if (distance <= pointerDistance && (closest === null || distance < closest.distance)) {
      closest = { distance, type, vertexIndex };
    }
  };
  outer.forEach((coordinate, index) => consider(coordinate, 'vertex', index));
  outer.forEach((_, index) => consider(midpointForEdge(outer, index), 'midpoint', null));
  return closest;
}

function isPointerOnRenderedHandle(
  map: MapLibreMap,
  event: PointerEvent,
  polygon: ReturnType<typeof geometryToEditable>[number],
): boolean {
  if (polygonHasHoles(polygon)) return false;
  const bounds = map.getCanvas().getBoundingClientRect();
  const point: [number, number] = [event.clientX - bounds.left, event.clientY - bounds.top];
  if (map.getLayer(terraDrawPointLayerId)) {
    const renderedHandle = map
      .queryRenderedFeatures(point, { layers: [terraDrawPointLayerId] })
      .some(
        (feature) =>
          feature.properties?.midPoint === true || feature.properties?.selectionPoint === true,
      );
    // Keep exact handles interactive before MapLibre has rendered Terra Draw's next frame.
    return renderedHandle || closestEditableHandle(map, event, polygon, 8) !== null;
  }
  return closestEditableHandle(map, event, polygon) !== null;
}

function fitMapToGeometry(
  map: MapLibreMap,
  geometry: RestrictedZoneGeometry | null,
  duration = 250,
): boolean {
  const vertices = allCoordinates(geometry);
  if (vertices.length === 0) return false;
  const longitudes = vertices.map((point) => point[0]);
  const latitudes = vertices.map((point) => point[1]);
  map.fitBounds(
    [
      [Math.min(...longitudes), Math.min(...latitudes)],
      [Math.max(...longitudes), Math.max(...latitudes)],
    ],
    { duration, maxZoom: 14, padding: 64 },
  );
  return true;
}

export function RestrictedZoneMapCanvas({
  geometry,
  mode = 'pan',
  onCanCompleteChange,
  onChange,
  onControllerChange,
  onModeResolved,
  onSelectPolygon,
  onSelectVertex,
  readOnly,
  selectedPolygonIndex = null,
}: RestrictedZoneMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const drawRef = useRef<TerraDraw | null>(null);
  const geometryRef = useRef(geometry);
  const emittedFingerprintRef = useRef<string | null>(null);
  const interactionOriginRef = useRef<RestrictedZoneGeometry | null>(geometry);
  const drawingPolygonIndexRef = useRef<number | null>(null);
  const polygonDragRef = useRef<PolygonDragSession | null>(null);
  const syncingRef = useRef(false);
  const selectedPolygonIndexRef = useRef(selectedPolygonIndex);
  const callbacksRef = useRef({
    onCanCompleteChange,
    onChange,
    onControllerChange,
    onModeResolved,
    onSelectPolygon,
    onSelectVertex,
  });
  const modeRef = useRef(mode);
  const lastFittedFingerprintRef = useRef<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    geometryRef.current = geometry;
    callbacksRef.current = {
      onCanCompleteChange,
      onChange,
      onControllerChange,
      onModeResolved,
      onSelectPolygon,
      onSelectVertex,
    };
  }, [
    geometry,
    onCanCompleteChange,
    onChange,
    onControllerChange,
    onModeResolved,
    onSelectPolygon,
    onSelectVertex,
  ]);

  useEffect(() => {
    selectedPolygonIndexRef.current = selectedPolygonIndex;
  }, [selectedPolygonIndex]);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;
    let active = true;
    let map: MapLibreMap | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let resizeFrame: number | null = null;
    let pointerDownHandler: ((event: PointerEvent) => void) | null = null;
    let pointerMoveHandler: ((event: PointerEvent) => void) | null = null;
    let pointerUpHandler: ((event: PointerEvent) => void) | null = null;
    let pointerCancelHandler: ((event: PointerEvent) => void) | null = null;
    let lostPointerCaptureHandler: ((event: PointerEvent) => void) | null = null;
    let escapeHandler: ((event: KeyboardEvent) => void) | null = null;
    let doubleClickHandler: ((event: MouseEvent) => void) | null = null;
    let loadStaticLayers: (() => void) | null = null;
    let handleMapError: (() => void) | null = null;
    const initialize = async () => {
      try {
        const mapLibre = await loadMapLibre();
        if (!active || containerRef.current === null) return;
        map = new mapLibre.Map({
          attributionControl: {},
          center: [106.7, 10.78],
          container: containerRef.current,
          style: resolveMapStyleUrl(process.env.NEXT_PUBLIC_MAP_STYLE_URL),
          zoom: 8,
        });
        mapRef.current = map;
        const instance = map;
        loadStaticLayers = () => {
          if (!active) return;
          normalizeNullableNumericStyleProperties(instance);
          if (!instance.getSource(sourceId)) {
            instance.addSource(sourceId, {
              data: staticGeometry(geometryRef.current, readOnly, selectedPolygonIndexRef.current),
              type: 'geojson',
            });
          }
          if (!instance.getLayer(fillLayerId)) {
            instance.addLayer({
              id: fillLayerId,
              paint: {
                'fill-color': '#dc2626',
                'fill-opacity': [
                  'case',
                  ['boolean', ['get', 'selected'], false],
                  0.32,
                  ['boolean', ['get', 'preservedHoles'], false],
                  0.18,
                  0.24,
                ],
              },
              source: sourceId,
              type: 'fill',
            });
          }
          if (!instance.getLayer(lineLayerId)) {
            instance.addLayer({
              id: lineLayerId,
              paint: {
                'line-color': [
                  'case',
                  ['boolean', ['get', 'selected'], false],
                  '#1d4ed8',
                  '#991b1b',
                ],
                'line-dasharray': [
                  'case',
                  ['boolean', ['get', 'preservedHoles'], false],
                  ['literal', [2, 2]],
                  ['literal', [1, 0]],
                ],
                'line-width': ['case', ['boolean', ['get', 'selected'], false], 5, 3],
              },
              source: sourceId,
              type: 'line',
            });
          }
        };
        instance.on('load', loadStaticLayers);
        instance.on('style.load', loadStaticLayers);
        handleMapError = () => {
          if (!active) return;
          setMapError('Không thể tải đầy đủ nền bản đồ. Hình học vẫn được giữ trong biểu mẫu.');
        };
        instance.on('error', handleMapError);
        instance.addControl(new mapLibre.NavigationControl(), 'top-right');

        // The dialog can finish laying out while the style is still loading.
        // Observe it immediately so MapLibre never keeps its constructor-time dimensions.
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            if (active) instance.resize();
          });
          resizeObserver.observe(container);
        }
        resizeFrame = requestAnimationFrame(() => {
          if (active) instance.resize();
        });

        if (!instance.loaded()) {
          await new Promise<void>((resolve) => instance.once('load', () => resolve()));
        }
        if (!active) return;
        instance.resize();

        if (!readOnly) {
          const draw = new TerraDraw({
            adapter: new TerraDrawMapLibreGLAdapter<MapLibreMap>({
              coordinatePrecision: RESTRICTED_ZONE_COORDINATE_PRECISION,
              map: instance,
              prefixId: 'restricted-zone-editor',
            }),
            modes: [
              new TerraDrawPolygonMode({
                keyEvents: { cancel: 'Escape', finish: 'Enter' },
                pointerDistance: 20,
                showCoordinatePoints: true,
                snapping: { toCoordinate: true },
                styles: {
                  fillColor: '#dc2626',
                  fillOpacity: 0.22,
                  outlineColor: '#991b1b',
                  outlineWidth: 3,
                  coordinatePointColor: '#ffffff',
                  coordinatePointOutlineColor: '#991b1b',
                  coordinatePointOutlineWidth: 3,
                  coordinatePointWidth: 7,
                },
                validation: ValidateNotSelfIntersecting,
              }),
              new TerraDrawSelectMode({
                allowManualDeselection: true,
                allowManualSelection: true,
                cursors: {
                  dragEnd: 'move',
                  dragStart: 'grabbing',
                  insertMidpoint: 'copy',
                  pointerOver: 'default',
                  pointerOverCoordinate: 'pointer',
                  pointerOverFeature: 'move',
                },
                dragEventThrottle: 2,
                flags: {
                  polygon: {
                    feature: {
                      draggable: false,
                      selfIntersectable: false,
                      coordinates: {
                        deletable: false,
                        draggable: true,
                        midpoints: { draggable: true },
                      },
                    },
                  },
                },
                keyEvents: { delete: null, deselect: 'Escape', rotate: null, scale: null },
                pointerDistance: 24,
                styles: {
                  midPointColor: '#ffffff',
                  midPointOutlineColor: '#2563eb',
                  midPointOutlineWidth: 3,
                  midPointWidth: 6,
                  selectedPolygonColor: '#2563eb',
                  selectedPolygonFillOpacity: 0.32,
                  selectedPolygonOutlineColor: '#1d4ed8',
                  selectedPolygonOutlineWidth: 4,
                  selectionPointColor: '#ffffff',
                  selectionPointOutlineColor: '#1d4ed8',
                  selectionPointOutlineWidth: 3,
                  selectionPointWidth: 8,
                },
              }),
            ],
          });
          drawRef.current = draw;
          draw.start();
          if (modeRef.current === 'draw') {
            drawingPolygonIndexRef.current = geometryToEditable(geometryRef.current).length;
            draw.setMode('polygon');
          } else {
            draw.setMode(modeRef.current === 'edit' ? 'select' : 'static');
          }
          instance.getCanvas().style.cursor =
            modeRef.current === 'pan'
              ? 'grab'
              : modeRef.current === 'draw'
                ? 'crosshair'
                : 'default';
          syncingRef.current = true;
          try {
            for (const [index, polygon] of geometryToEditable(geometryRef.current).entries()) {
              if (polygonHasHoles(polygon)) continue;
              draw.addFeatures([
                {
                  id: draw.getFeatureId(),
                  type: 'Feature',
                  properties: { mode: 'polygon', [featureIndexProperty]: index },
                  geometry: {
                    type: 'Polygon',
                    coordinates: polygon as unknown as number[][][],
                  },
                },
              ]);
            }
          } finally {
            syncingRef.current = false;
          }

          const emitSnapshot = (commit: boolean, source: string) => {
            const next = geometryFromDraw(
              draw,
              geometryRef.current,
              drawingPolygonIndexRef.current,
            );
            emittedFingerprintRef.current = geometryFingerprint(next);
            callbacksRef.current.onChange?.(next, {
              commit,
              previousGeometry: commit ? interactionOriginRef.current : undefined,
              source,
            });
            if (commit) interactionOriginRef.current = next;
          };
          draw.on('change', (_ids, type, context) => {
            if (syncingRef.current || (context && 'origin' in context && context.origin === 'api'))
              return;
            if (modeRef.current === 'draw') {
              const current = draw
                .getSnapshot()
                .find((feature) => feature.properties.currentlyDrawing === true);
              const count =
                current?.geometry.type === 'Polygon'
                  ? Math.max(0, current.geometry.coordinates[0]!.length - 1)
                  : 0;
              callbacksRef.current.onCanCompleteChange?.(count >= 3);
              return;
            }
            if (modeRef.current === 'edit' && type === 'update') return;
          });
          draw.on('finish', (id, context) => {
            if (context.action === 'draw') {
              const targetIndex =
                drawingPolygonIndexRef.current ?? geometryToEditable(geometryRef.current).length;
              draw.updateFeatureProperties(id, { [featureIndexProperty]: targetIndex });
              callbacksRef.current.onCanCompleteChange?.(false);
              selectedPolygonIndexRef.current = targetIndex;
              callbacksRef.current.onSelectPolygon?.(targetIndex);
            }
            emitSnapshot(true, `terra-draw:${context.action}`);
            if (context.action === 'draw') {
              drawingPolygonIndexRef.current = null;
              draw.setMode('select');
              modeRef.current = 'edit';
              callbacksRef.current.onModeResolved?.('edit');
            }
          });
          draw.on('select', (id) => {
            const feature = draw.getSnapshotFeature(id);
            if (feature && isEditorFeature(feature)) {
              const index = polygonIndex(feature);
              if (index !== null) {
                selectedPolygonIndexRef.current = index;
                callbacksRef.current.onSelectPolygon?.(index);
              }
            }
          });
          draw.on('deselect', () => {
            selectedPolygonIndexRef.current = null;
            callbacksRef.current.onSelectPolygon?.(null);
          });

          draw.getSnapshot();
          const eventElement = instance.getCanvas();
          const featureForPolygon = (polygonIndexValue: number) =>
            editableFeatures(draw).find(
              (candidate) => polygonIndex(candidate) === polygonIndexValue,
            );
          const selectPolygon = (polygonIndexValue: number) => {
            selectedPolygonIndexRef.current = polygonIndexValue;
            callbacksRef.current.onSelectPolygon?.(polygonIndexValue);
            const feature = featureForPolygon(polygonIndexValue);
            if (feature?.id !== undefined) draw.selectFeature(feature.id);
          };
          const renderDraggedGeometry = (
            next: RestrictedZoneGeometry | null,
            polygonIndexValue: number,
          ) => {
            const polygon = geometryToEditable(next)[polygonIndexValue];
            const feature = featureForPolygon(polygonIndexValue);
            if (polygon && feature?.id !== undefined && !polygonHasHoles(polygon)) {
              syncingRef.current = true;
              try {
                draw.updateFeatureGeometry(feature.id, {
                  type: 'Polygon',
                  coordinates: polygon as unknown as number[][][],
                });
              } finally {
                syncingRef.current = false;
              }
            }
            setStaticSource(instance, next, false, polygonIndexValue);
          };
          const finishPolygonDrag = (
            pointerId: number,
            cancelled: boolean,
            event?: PointerEvent,
          ) => {
            const session = polygonDragRef.current;
            if (session === null || session.pointerId !== pointerId) return;
            polygonDragRef.current = null;
            if (cancelled) {
              renderDraggedGeometry(session.originGeometry, session.polygonIndex);
            } else if (session.moved) {
              geometryRef.current = session.currentGeometry;
              emittedFingerprintRef.current = geometryFingerprint(session.currentGeometry);
              interactionOriginRef.current = session.currentGeometry;
              callbacksRef.current.onChange?.(session.currentGeometry, {
                commit: true,
                previousGeometry: session.originGeometry,
                source: 'map-drag-feature',
              });
            }
            if (session.dragPanWasEnabled) instance.dragPan.enable();
            if (eventElement.hasPointerCapture(pointerId)) {
              eventElement.releasePointerCapture(pointerId);
            }
            eventElement.style.cursor = modeRef.current === 'edit' ? 'move' : 'default';
            event?.preventDefault();
            event?.stopImmediatePropagation();
          };
          pointerDownHandler = (event) => {
            if (modeRef.current === 'pan') {
              eventElement.style.cursor = 'grabbing';
              return;
            }
            if (modeRef.current !== 'edit') return;
            const originGeometry = geometryRef.current;
            const coordinate = coordinateFromPointer(instance, event);
            const candidates = polygonIndexesAtCoordinate(originGeometry, coordinate);
            const currentSelection = selectedPolygonIndexRef.current;
            const targetIndex =
              currentSelection !== null && candidates.includes(currentSelection)
                ? currentSelection
                : (candidates.at(-1) ?? null);
            if (targetIndex === null) {
              selectedPolygonIndexRef.current = null;
              callbacksRef.current.onSelectPolygon?.(null);
              eventElement.style.cursor = 'default';
              return;
            }
            selectPolygon(targetIndex);
            const polygon = geometryToEditable(originGeometry)[targetIndex];
            if (!polygon) return;
            const handle = closestEditableHandle(instance, event, polygon);
            callbacksRef.current.onSelectVertex?.(
              targetIndex,
              handle?.type === 'vertex' ? handle.vertexIndex : null,
            );
            if (isPointerOnRenderedHandle(instance, event, polygon)) return;
            const dragPanWasEnabled = instance.dragPan.isEnabled();
            if (dragPanWasEnabled) instance.dragPan.disable();
            polygonDragRef.current = {
              currentGeometry: originGeometry,
              dragPanWasEnabled,
              moved: false,
              originGeometry,
              pointerId: event.pointerId,
              polygonIndex: targetIndex,
              start: coordinate,
            };
            eventElement.setPointerCapture(event.pointerId);
            eventElement.style.cursor = 'grabbing';
            event.preventDefault();
            event.stopImmediatePropagation();
          };
          pointerMoveHandler = (event) => {
            const session = polygonDragRef.current;
            if (session !== null && session.pointerId === event.pointerId) {
              const coordinate = coordinateFromPointer(instance, event);
              const next = translatePolygon(
                session.originGeometry,
                session.polygonIndex,
                coordinate[0] - session.start[0],
                coordinate[1] - session.start[1],
              );
              session.currentGeometry = next;
              session.moved =
                geometryFingerprint(next) !== geometryFingerprint(session.originGeometry);
              renderDraggedGeometry(next, session.polygonIndex);
              event.preventDefault();
              event.stopImmediatePropagation();
              return;
            }
            if (modeRef.current === 'pan') {
              eventElement.style.cursor = 'grab';
              return;
            }
            if (modeRef.current === 'draw') {
              eventElement.style.cursor = 'crosshair';
              return;
            }
            const coordinate = coordinateFromPointer(instance, event);
            const candidates = polygonIndexesAtCoordinate(geometryRef.current, coordinate);
            const currentSelection = selectedPolygonIndexRef.current;
            const targetIndex =
              currentSelection !== null && candidates.includes(currentSelection)
                ? currentSelection
                : (candidates.at(-1) ?? null);
            const polygon =
              targetIndex === null
                ? undefined
                : geometryToEditable(geometryRef.current)[targetIndex];
            eventElement.style.cursor =
              polygon && isPointerOnRenderedHandle(instance, event, polygon)
                ? 'pointer'
                : polygon
                  ? 'move'
                  : 'default';
          };
          pointerUpHandler = (event) => {
            if (polygonDragRef.current !== null) {
              finishPolygonDrag(event.pointerId, false, event);
            } else if (modeRef.current === 'pan') {
              eventElement.style.cursor = 'grab';
            }
          };
          pointerCancelHandler = (event) => finishPolygonDrag(event.pointerId, true, event);
          lostPointerCaptureHandler = (event) => finishPolygonDrag(event.pointerId, true, event);
          escapeHandler = (event) => {
            const session = polygonDragRef.current;
            if (event.key !== 'Escape' || session === null) return;
            event.preventDefault();
            finishPolygonDrag(session.pointerId, true);
          };
          eventElement.addEventListener('pointerdown', pointerDownHandler, true);
          eventElement.addEventListener('pointermove', pointerMoveHandler);
          eventElement.addEventListener('pointerup', pointerUpHandler, true);
          eventElement.addEventListener('pointercancel', pointerCancelHandler, true);
          eventElement.addEventListener('lostpointercapture', lostPointerCaptureHandler, true);
          window.addEventListener('keydown', escapeHandler);
          doubleClickHandler = (event) => {
            if (modeRef.current !== 'draw') return;
            event.preventDefault();
            event.stopPropagation();
            eventElement.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Enter' }));
          };
          eventElement.addEventListener('dblclick', doubleClickHandler, true);
        }

        const fitGeometry = () => {
          if (fitMapToGeometry(instance, geometryRef.current)) {
            lastFittedFingerprintRef.current = geometryFingerprint(geometryRef.current);
          }
        };
        callbacksRef.current.onControllerChange?.({
          completePolygon: () =>
            instance
              .getCanvas()
              .dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Enter' })),
          fitGeometry,
          focusVertex: (polygonIndexValue: number, vertexIndex: number) => {
            const polygon = geometryToEditable(geometryRef.current)[polygonIndexValue];
            const coordinate = openRing(polygon?.[0] ?? [])[vertexIndex];
            if (coordinate)
              instance.easeTo({
                center: [coordinate[0], coordinate[1]],
                duration: 250,
                zoom: Math.max(instance.getZoom(), 14),
              });
          },
        });
        if (readOnly) fitGeometry();
      } catch {
        if (active)
          setMapError(
            'Không thể hiển thị bản đồ trong trình duyệt này. Bạn vẫn có thể nhập và chỉnh tọa độ trong panel.',
          );
      }
    };
    void initialize();
    return () => {
      active = false;
      callbacksRef.current.onControllerChange?.(null);
      resizeObserver?.disconnect();
      if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
      if (pointerDownHandler && map)
        map.getCanvas().removeEventListener('pointerdown', pointerDownHandler, true);
      if (pointerMoveHandler && map)
        map.getCanvas().removeEventListener('pointermove', pointerMoveHandler);
      if (pointerUpHandler && map)
        map.getCanvas().removeEventListener('pointerup', pointerUpHandler, true);
      if (pointerCancelHandler && map)
        map.getCanvas().removeEventListener('pointercancel', pointerCancelHandler, true);
      if (lostPointerCaptureHandler && map)
        map.getCanvas().removeEventListener('lostpointercapture', lostPointerCaptureHandler, true);
      if (escapeHandler) window.removeEventListener('keydown', escapeHandler);
      if (doubleClickHandler && map)
        map.getCanvas().removeEventListener('dblclick', doubleClickHandler, true);
      const activeDrag = polygonDragRef.current;
      if (activeDrag?.dragPanWasEnabled && map) map.dragPan.enable();
      drawRef.current?.stop();
      drawRef.current = null;
      if (map && loadStaticLayers) {
        map.off('load', loadStaticLayers);
        map.off('style.load', loadStaticLayers);
      }
      if (map && handleMapError) map.off('error', handleMapError);
      map?.remove();
      polygonDragRef.current = null;
      mapRef.current = null;
      lastFittedFingerprintRef.current = null;
    };
  }, [readOnly, retryKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (map) setStaticSource(map, geometry, readOnly, selectedPolygonIndexRef.current);
    const draw = drawRef.current;
    if (!draw || geometryFingerprint(geometry) === emittedFingerprintRef.current) {
      emittedFingerprintRef.current = null;
      return;
    }
    syncingRef.current = true;
    try {
      const current = editableFeatures(draw);
      if (current.length > 0) draw.removeFeatures(current.map((feature) => feature.id!));
      const polygons = geometryToEditable(geometry);
      for (const [index, polygon] of polygons.entries()) {
        if (polygonHasHoles(polygon)) continue;
        const id = draw.getFeatureId();
        draw.addFeatures([
          {
            id,
            type: 'Feature',
            properties: { mode: 'polygon', [featureIndexProperty]: index },
            geometry: { type: 'Polygon', coordinates: polygon as unknown as number[][][] },
          },
        ]);
      }
    } finally {
      syncingRef.current = false;
    }
  }, [geometry, readOnly]);

  useEffect(() => {
    const map = mapRef.current;
    if (!readOnly || !map || !map.loaded()) return;
    const fingerprint = geometryFingerprint(geometry);
    if (fingerprint === lastFittedFingerprintRef.current) return;
    const frame = requestAnimationFrame(() => {
      if (mapRef.current !== map) return;
      if (fitMapToGeometry(map, geometry)) lastFittedFingerprintRef.current = fingerprint;
    });
    return () => cancelAnimationFrame(frame);
  }, [geometry, readOnly]);

  useEffect(() => {
    modeRef.current = mode;
    const draw = drawRef.current;
    const map = mapRef.current;
    if (!draw || !map) return;
    interactionOriginRef.current = geometryRef.current;
    callbacksRef.current.onCanCompleteChange?.(false);
    map.getCanvas().style.cursor =
      mode === 'pan' ? 'grab' : mode === 'edit' ? 'default' : 'crosshair';
    if (mode === 'draw') {
      drawingPolygonIndexRef.current = geometryToEditable(geometryRef.current).length;
      draw.setMode('polygon');
      return;
    }
    drawingPolygonIndexRef.current = null;
    draw.setMode(mode === 'edit' ? 'select' : 'static');
  }, [mode]);

  useEffect(() => {
    const map = mapRef.current;
    if (map) setStaticSource(map, geometryRef.current, readOnly, selectedPolygonIndex);
    if (mode !== 'edit') return;
    const draw = drawRef.current;
    if (!draw) return;
    const features = editableFeatures(draw);
    if (selectedPolygonIndex === null) {
      const selected = features.find((candidate) => candidate.properties.selected === true);
      if (selected?.id !== undefined) draw.deselectFeature(selected.id);
      return;
    }
    const feature = features.find((candidate) => polygonIndex(candidate) === selectedPolygonIndex);
    if (feature?.id !== undefined && feature.properties.selected !== true) {
      draw.selectFeature(feature.id);
    }
  }, [mode, readOnly, selectedPolygonIndex]);

  return (
    <div className="relative h-full min-h-[22rem] overflow-hidden bg-muted">
      <div
        aria-describedby="restricted-zone-map-help"
        aria-label={
          readOnly ? 'Bản xem trước khu vực hạn chế' : 'Trình chỉnh sửa đa giác khu vực hạn chế'
        }
        className="h-full w-full"
        ref={containerRef}
        role="application"
      />
      <p className="sr-only" id="restricted-zone-map-help">
        Dùng thanh công cụ để chọn chế độ. Bạn cũng có thể chỉnh tọa độ bằng bàn phím trong danh
        sách.
      </p>
      {!readOnly && selectedPolygonIndex !== null ? (
        <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-md border bg-background/95 px-2 py-1 text-xs font-medium shadow-sm">
          Đang chọn vùng {selectedPolygonIndex + 1}
        </div>
      ) : null}
      {mapError ? (
        <div
          className="absolute inset-x-3 bottom-3 z-10 rounded-md border bg-background p-3 shadow"
          role="alert"
        >
          <p className="text-sm">{mapError}</p>
          <button
            className={`${buttonClass} mt-2`}
            onClick={() => {
              setMapError(null);
              setRetryKey((value) => value + 1);
            }}
            type="button"
          >
            <RefreshCw aria-hidden="true" className="size-4" /> Thử tải lại bản đồ
          </button>
        </div>
      ) : null}
    </div>
  );
}
