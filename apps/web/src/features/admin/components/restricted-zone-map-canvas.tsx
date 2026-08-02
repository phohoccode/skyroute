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
  openRing,
  polygonHasHoles,
} from '@web/features/admin/components/geometry-editor/geometry-utils';
import type {
  GeometryEditorChange,
  GeometryEditorMode,
} from '@web/features/admin/components/geometry-editor/geometry.types';
import { loadMapLibre } from '@web/features/flight-plans/components/maplibre-loader';
import { resolveMapStyleUrl } from '@web/lib/map/map-config';

const sourceId = 'admin-restricted-zone-static-geometry';
const fillLayerId = 'admin-restricted-zone-static-fill';
const lineLayerId = 'admin-restricted-zone-static-outline';
const featureIndexProperty = 'editorPolygonIndex';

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
  onSelectPolygon?(polygonIndex: number): void;
  onSelectVertex?(polygonIndex: number, vertexIndex: number | null): void;
  onDeleteVertex?(polygonIndex: number, vertexIndex: number): void;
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
): GeoJSON.FeatureCollection {
  if (geometry === null) return { type: 'FeatureCollection', features: [] };
  const polygons = geometryToEditable(geometry);
  const coordinates = readOnly ? polygons : polygons.filter((polygon) => polygonHasHoles(polygon));
  return {
    type: 'FeatureCollection',
    features: coordinates.map((polygon, index) => ({
      type: 'Feature',
      properties: { preservedHoles: polygonHasHoles(polygon), polygonIndex: index },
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
) {
  const source = map.getSource(sourceId) as GeoJSONSource | undefined;
  source?.setData(staticGeometry(geometry, readOnly));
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
  onDeleteVertex,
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
  const syncingRef = useRef(false);
  const callbacksRef = useRef({
    onCanCompleteChange,
    onChange,
    onControllerChange,
    onDeleteVertex,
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
      onDeleteVertex,
      onModeResolved,
      onSelectPolygon,
      onSelectVertex,
    };
  }, [
    geometry,
    onCanCompleteChange,
    onChange,
    onControllerChange,
    onDeleteVertex,
    onModeResolved,
    onSelectPolygon,
    onSelectVertex,
  ]);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;
    let active = true;
    let map: MapLibreMap | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let resizeFrame: number | null = null;
    let pointerHandler: ((event: PointerEvent) => void) | null = null;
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
          if (!instance.getSource(sourceId)) {
            instance.addSource(sourceId, {
              data: staticGeometry(geometryRef.current, readOnly),
              type: 'geojson',
            });
          }
          if (!instance.getLayer(fillLayerId)) {
            instance.addLayer({
              id: fillLayerId,
              paint: {
                'fill-color': '#dc2626',
                'fill-opacity': ['case', ['boolean', ['get', 'preservedHoles'], false], 0.18, 0.24],
              },
              source: sourceId,
              type: 'fill',
            });
          }
          if (!instance.getLayer(lineLayerId)) {
            instance.addLayer({
              id: lineLayerId,
              paint: {
                'line-color': '#991b1b',
                'line-dasharray': [
                  'case',
                  ['boolean', ['get', 'preservedHoles'], false],
                  ['literal', [2, 2]],
                  ['literal', [1, 0]],
                ],
                'line-width': 3,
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
                dragEventThrottle: 2,
                flags: {
                  polygon: {
                    feature: {
                      draggable: true,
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
            if (modeRef.current === 'edit' && type === 'update') emitSnapshot(false, 'map-edit');
          });
          draw.on('finish', (id, context) => {
            if (context.action === 'draw') {
              const targetIndex =
                drawingPolygonIndexRef.current ?? geometryToEditable(geometryRef.current).length;
              draw.updateFeatureProperties(id, { [featureIndexProperty]: targetIndex });
              callbacksRef.current.onCanCompleteChange?.(false);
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
              if (index !== null) callbacksRef.current.onSelectPolygon?.(index);
            }
          });

          pointerHandler = (event) => {
            if (modeRef.current !== 'edit' && modeRef.current !== 'delete-vertex') return;
            const nearest = draw
              .getFeaturesAtPointerEvent(event, {
                addClosestCoordinateInfoToProperties: true,
                ignoreCurrentlyDrawing: true,
                ignoreSelectFeatures: true,
                pointerDistance: 28,
              })
              .filter(isEditorFeature)
              .sort(
                (left, right) =>
                  Number(left.properties.closestCoordinatePixelDistanceToEvent ?? Infinity) -
                  Number(right.properties.closestCoordinatePixelDistanceToEvent ?? Infinity),
              )[0];
            if (!nearest) return;
            const index = polygonIndex(nearest);
            const vertexIndex = Number(nearest.properties.closestCoordinateIndexToEvent);
            const distance = Number(nearest.properties.closestCoordinatePixelDistanceToEvent);
            if (index === null || !Number.isInteger(vertexIndex) || distance > 28) return;
            callbacksRef.current.onSelectVertex?.(index, vertexIndex);
            if (modeRef.current === 'delete-vertex' && event.type === 'pointerdown') {
              event.preventDefault();
              event.stopImmediatePropagation();
              callbacksRef.current.onDeleteVertex?.(index, vertexIndex);
            }
          };
          draw.getSnapshot();
          const eventElement = instance.getCanvas();
          eventElement.addEventListener('pointerdown', pointerHandler, true);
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
      if (pointerHandler && map)
        map.getCanvas().removeEventListener('pointerdown', pointerHandler, true);
      if (doubleClickHandler && map)
        map.getCanvas().removeEventListener('dblclick', doubleClickHandler, true);
      drawRef.current?.stop();
      drawRef.current = null;
      if (map && loadStaticLayers) {
        map.off('load', loadStaticLayers);
        map.off('style.load', loadStaticLayers);
      }
      if (map && handleMapError) map.off('error', handleMapError);
      map?.remove();
      mapRef.current = null;
      lastFittedFingerprintRef.current = null;
    };
  }, [readOnly, retryKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (map) setStaticSource(map, geometry, readOnly);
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
    if (mode === 'draw') {
      drawingPolygonIndexRef.current = geometryToEditable(geometryRef.current).length;
      draw.setMode('polygon');
      return;
    }
    drawingPolygonIndexRef.current = null;
    draw.setMode(mode === 'edit' ? 'select' : 'static');
    if (mode === 'pan' || mode === 'delete-vertex') map.dragPan.enable();
  }, [mode]);

  useEffect(() => {
    if (mode !== 'edit' || selectedPolygonIndex === null) return;
    const draw = drawRef.current;
    const feature = draw
      ? editableFeatures(draw).find((candidate) => polygonIndex(candidate) === selectedPolygonIndex)
      : undefined;
    if (draw && feature?.id !== undefined) draw.selectFeature(feature.id);
  }, [mode, selectedPolygonIndex]);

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
