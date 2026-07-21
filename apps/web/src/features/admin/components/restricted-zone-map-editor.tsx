'use client';

import { Focus, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';

import type { RestrictedZoneGeometry } from '@web/features/admin/api/admin-api';
import { buttonClass, inputClass } from '@web/features/admin/components/admin-ui';
import { loadMapLibre } from '@web/features/flight-plans/components/maplibre-loader';

const sourceId = 'admin-restricted-zone-geometry';
const fillLayerId = 'admin-restricted-zone-fill';
const lineLayerId = 'admin-restricted-zone-outline';
const defaultStyleUrl = 'https://demotiles.maplibre.org/style.json';

type Position = readonly [number, number];

function outerRing(geometry: RestrictedZoneGeometry | null): readonly Position[] {
  if (geometry === null) return [];
  if (geometry.type === 'Polygon') return (geometry.coordinates[0] ?? []) as readonly Position[];
  return (
    ((geometry.coordinates[0] as readonly unknown[] | undefined)?.[0] as
      readonly Position[] | undefined) ?? []
  );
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

export function RestrictedZoneMapEditor({
  geometry,
  onChange,
  readOnly = false,
}: Readonly<{
  geometry: RestrictedZoneGeometry | null;
  onChange?(geometry: RestrictedZoneGeometry | null): void;
  readOnly?: boolean;
}>) {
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
              type: 'geojson',
              data: geometryRef.current ?? { type: 'FeatureCollection', features: [] },
            });
          }
          if (!instance.getLayer(fillLayerId)) {
            instance.addLayer({
              id: fillLayerId,
              source: sourceId,
              type: 'fill',
              paint: { 'fill-color': '#dc2626', 'fill-opacity': 0.24 },
            });
          }
          if (!instance.getLayer(lineLayerId)) {
            instance.addLayer({
              id: lineLayerId,
              source: sourceId,
              type: 'line',
              paint: { 'line-color': '#991b1b', 'line-width': 3 },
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
          setMapError('The map tiles could not load. Use the coordinate editor below.'),
        );
        instance.addControl(new mapLibre.NavigationControl(), 'top-right');
      } catch {
        if (active)
          setMapError('This browser cannot display the map. Use the coordinate editor below.');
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

  const ring = outerRing(geometry);
  const vertices = ring.length > 1 ? ring.slice(0, -1) : ring;
  const fit = () => {
    if (vertices.length === 0) return;
    const longitudes = vertices.map((point) => point[0]);
    const latitudes = vertices.map((point) => point[1]);
    mapRef.current?.fitBounds(
      [
        [Math.min(...longitudes), Math.min(...latitudes)],
        [Math.max(...longitudes), Math.max(...latitudes)],
      ],
      { padding: 48, maxZoom: 14 },
    );
  };
  const updateVertex = (index: number, coordinate: 0 | 1, value: number) => {
    if (!Number.isFinite(value) || !onChange) return;
    const next = vertices.map((point, current) =>
      current === index
        ? ([coordinate === 0 ? value : point[0], coordinate === 1 ? value : point[1]] as Position)
        : point,
    );
    onChange(fromRing(next));
  };

  return (
    <div className="space-y-3">
      <div
        aria-label={readOnly ? 'Restricted zone map preview' : 'Restricted zone polygon editor'}
        className="h-72 overflow-hidden rounded-md border bg-muted"
        ref={containerRef}
        role="application"
      />
      {mapError ? (
        <p className="text-sm text-destructive" role="alert">
          {mapError}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <button
          className={buttonClass}
          disabled={vertices.length === 0}
          onClick={fit}
          type="button"
        >
          <Focus aria-hidden="true" className="size-4" /> Fit geometry
        </button>
        {!readOnly ? (
          <button
            className={buttonClass}
            disabled={vertices.length === 0}
            onClick={() => onChange?.(null)}
            type="button"
          >
            <Trash2 aria-hidden="true" className="size-4" /> Clear polygon
          </button>
        ) : null}
        <span className="text-sm text-muted-foreground">{vertices.length} vertices</span>
      </div>
      {!readOnly ? (
        <div>
          <p className="text-sm text-muted-foreground">
            Click the map to add vertices. Coordinates are always longitude, latitude. Edit values
            below for keyboard access.
          </p>
          {vertices.length === 0 ? (
            <button
              className={`${buttonClass} mt-3`}
              onClick={() =>
                onChange?.(
                  fromRing([
                    [106.68, 10.77],
                    [106.72, 10.77],
                    [106.7, 10.81],
                  ]),
                )
              }
              type="button"
            >
              <RotateCcw aria-hidden="true" className="size-4" /> Add editable sample triangle
            </button>
          ) : (
            <div className="mt-3 grid gap-2">
              {vertices.map((position, index) => (
                <div
                  className="grid grid-cols-[3rem_1fr_1fr_auto] items-end gap-2"
                  key={`${index}-${position.join('-')}`}
                >
                  <span className="pb-2 text-xs font-medium">#{index + 1}</span>
                  <label className="text-xs font-medium">
                    Longitude
                    <input
                      className={`${inputClass} mt-1`}
                      max="180"
                      min="-180"
                      onChange={(event) => updateVertex(index, 0, Number(event.target.value))}
                      step="any"
                      type="number"
                      value={position[0]}
                    />
                  </label>
                  <label className="text-xs font-medium">
                    Latitude
                    <input
                      className={`${inputClass} mt-1`}
                      max="90"
                      min="-90"
                      onChange={(event) => updateVertex(index, 1, Number(event.target.value))}
                      step="any"
                      type="number"
                      value={position[1]}
                    />
                  </label>
                  <button
                    aria-label={`Delete vertex ${index + 1}`}
                    className={buttonClass}
                    onClick={() =>
                      onChange?.(fromRing(vertices.filter((_, current) => current !== index)))
                    }
                    type="button"
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
