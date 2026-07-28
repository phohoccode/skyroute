'use client';

import { Focus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';

import type { RestrictedZoneGeometry } from '@web/features/admin/api/admin-api';
import { buttonClass } from '@web/features/admin/components/admin-ui';
import { loadMapLibre } from '@web/features/flight-plans/components/maplibre-loader';

const sourceId = 'admin-restricted-zone-geometry';
const fillLayerId = 'admin-restricted-zone-fill';
const lineLayerId = 'admin-restricted-zone-outline';
const defaultStyleUrl = 'https://demotiles.maplibre.org/style.json';

type Position = readonly [number, number];

function outerRing(geometry: RestrictedZoneGeometry | null): readonly Position[] {
  if (geometry === null) return [];
  if (geometry.type === 'Polygon') return geometry.coordinates[0] ?? [];
  return geometry.coordinates[0]?.[0] ?? [];
}

function allPositions(geometry: RestrictedZoneGeometry | null): readonly Position[] {
  if (geometry === null) return [];
  return geometry.type === 'Polygon' ? geometry.coordinates.flat() : geometry.coordinates.flat(2);
}

function fromRing(ring: readonly Position[]): RestrictedZoneGeometry | null {
  if (ring.length < 3) return null;
  const open =
    ring.length > 1 && ring[0]?.[0] === ring.at(-1)?.[0] && ring[0]?.[1] === ring.at(-1)?.[1]
      ? ring.slice(0, -1)
      : ring;
  if (open.length < 3) return null;
  return { type: 'Polygon', coordinates: [[...open, open[0]!]] };
}

export type RestrictedZoneMapCanvasProps = Readonly<{
  geometry: RestrictedZoneGeometry | null;
  onChange?(geometry: RestrictedZoneGeometry | null): void;
  readOnly: boolean;
}>;

export function RestrictedZoneMapCanvas({
  geometry,
  onChange,
  readOnly,
}: RestrictedZoneMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const geometryRef = useRef(geometry);
  const onChangeRef = useRef(onChange);
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    geometryRef.current = geometry;
    onChangeRef.current = onChange;
  }, [geometry, onChange]);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;
    let active = true;
    let map: MapLibreMap | null = null;
    const initialize = async () => {
      try {
        const mapLibre = await loadMapLibre();
        if (!active || containerRef.current === null) return;
        map = new mapLibre.Map({
          center: [106.7, 10.78],
          container: containerRef.current,
          style: process.env.NEXT_PUBLIC_MAP_STYLE_URL?.trim() || defaultStyleUrl,
          zoom: 8,
        });
        mapRef.current = map;
        const instance = map;
        const load = () => {
          if (!instance.getSource(sourceId)) {
            instance.addSource(sourceId, {
              data: geometryRef.current ?? { type: 'FeatureCollection', features: [] },
              type: 'geojson',
            });
          }
          if (!instance.getLayer(fillLayerId)) {
            instance.addLayer({
              id: fillLayerId,
              paint: { 'fill-color': '#dc2626', 'fill-opacity': 0.24 },
              source: sourceId,
              type: 'fill',
            });
          }
          if (!instance.getLayer(lineLayerId)) {
            instance.addLayer({
              id: lineLayerId,
              paint: { 'line-color': '#991b1b', 'line-width': 3 },
              source: sourceId,
              type: 'line',
            });
          }
        };
        const click = (event: { lngLat: { lat: number; lng: number } }) => {
          if (readOnly || !onChangeRef.current) return;
          const current = outerRing(geometryRef.current);
          const open = current.length > 1 ? current.slice(0, -1) : current;
          onChangeRef.current(fromRing([...open, [event.lngLat.lng, event.lngLat.lat]]));
        };
        instance.on('load', load);
        instance.on('style.load', load);
        instance.on('click', click);
        instance.on('error', () =>
          setMapError('Không thể tải ô bản đồ. Hãy dùng trình chỉnh sửa tọa độ bên dưới.'),
        );
        instance.addControl(new mapLibre.NavigationControl(), 'top-right');
      } catch {
        if (active)
          setMapError(
            'Trình duyệt này không thể hiển thị bản đồ. Hãy dùng trình chỉnh sửa tọa độ bên dưới.',
          );
      }
    };
    void initialize();
    return () => {
      active = false;
      map?.remove();
      mapRef.current = null;
    };
  }, [readOnly]);

  useEffect(() => {
    const source = mapRef.current?.getSource(sourceId) as GeoJSONSource | undefined;
    source?.setData((geometry ?? { type: 'FeatureCollection', features: [] }) as never);
  }, [geometry]);

  const vertices = allPositions(geometry);
  const fit = () => {
    if (vertices.length === 0) return;
    const longitudes = vertices.map((point) => point[0]);
    const latitudes = vertices.map((point) => point[1]);
    mapRef.current?.fitBounds(
      [
        [Math.min(...longitudes), Math.min(...latitudes)],
        [Math.max(...longitudes), Math.max(...latitudes)],
      ],
      { maxZoom: 14, padding: 48 },
    );
  };

  return (
    <div className="space-y-3">
      <div
        aria-label={
          readOnly ? 'Bản xem trước khu vực hạn chế' : 'Trình chỉnh sửa đa giác khu vực hạn chế'
        }
        className="h-72 overflow-hidden rounded-md border bg-muted"
        ref={containerRef}
        role="application"
      />
      {mapError ? (
        <p className="text-sm text-destructive" role="alert">
          {mapError}
        </p>
      ) : null}
      <button className={buttonClass} disabled={vertices.length === 0} onClick={fit} type="button">
        <Focus aria-hidden="true" className="size-4" /> Căn vừa hình học
      </button>
    </div>
  );
}
