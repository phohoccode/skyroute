'use client';

import { useEffect, useRef, useState } from 'react';
import type { Map as MapLibreMap, Marker } from 'maplibre-gl';

import { loadMapLibre } from '@web/lib/map/maplibre-loader';
import {
  DEFAULT_VIETNAM_MAP_CENTER,
  DEFAULT_VIETNAM_MAP_ZOOM,
  normalizeNullableNumericStyleProperties,
  resolveMapStyleUrl,
} from '@web/lib/map/map-config';

import type { FlightPlanTemplateListItem } from '../types';

export type FlightPlanTemplateDiscoveryMapProps = Readonly<{
  items: readonly FlightPlanTemplateListItem[];
  onSelect(id: string): void;
  selectedId: string | null;
}>;

export function FlightPlanTemplateDiscoveryMapCanvas({
  items,
  onSelect,
  selectedId,
}: FlightPlanTemplateDiscoveryMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const onSelectRef = useRef(onSelect);
  const [readyVersion, setReadyVersion] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    let active = true;
    let map: MapLibreMap | null = null;
    const initialize = async (): Promise<void> => {
      try {
        const mapLibre = await loadMapLibre();
        if (!active || containerRef.current === null) return;
        map = new mapLibre.Map({
          attributionControl: {},
          center: DEFAULT_VIETNAM_MAP_CENTER,
          container: containerRef.current,
          style: resolveMapStyleUrl(process.env.NEXT_PUBLIC_MAP_STYLE_URL),
          zoom: DEFAULT_VIETNAM_MAP_ZOOM,
        });
        const instance = map;
        mapRef.current = instance;
        instance.addControl(new mapLibre.NavigationControl(), 'top-right');
        instance.on('style.load', () => normalizeNullableNumericStyleProperties(instance));
        instance.once('load', () => {
          normalizeNullableNumericStyleProperties(instance);
          if (active) setReadyVersion((version) => version + 1);
        });
        instance.on('error', () => active && setFailed(true));
      } catch {
        if (active) setFailed(true);
      }
    };
    void initialize();
    return () => {
      active = false;
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      mapRef.current = null;
      map?.remove();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (map === null || readyVersion === 0) return;
    let cancelled = false;
    const updateMarkers = async (): Promise<void> => {
      const mapLibre = await loadMapLibre();
      if (cancelled) return;
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = items.map((template) => {
        const element = document.createElement('button');
        element.type = 'button';
        element.className = `size-7 rounded-full border-2 border-background ring-4 ring-primary/25 outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          template.id === selectedId ? 'bg-destructive' : 'bg-primary'
        }`;
        element.setAttribute('aria-label', `Xem mẫu ${template.name} trong danh sách`);
        element.title = template.name;
        element.addEventListener('click', () => onSelectRef.current(template.id));
        return new mapLibre.Marker({ element })
          .setLngLat([
            template.routeSummary.centroid.longitude,
            template.routeSummary.centroid.latitude,
          ])
          .addTo(map);
      });
      if (items.length === 1) {
        const first = items[0];
        if (first !== undefined) {
          map.easeTo({
            center: [first.routeSummary.centroid.longitude, first.routeSummary.centroid.latitude],
            duration: 0,
            zoom: 10,
          });
        }
      } else if (items.length > 1) {
        const bounds = new mapLibre.LngLatBounds();
        for (const item of items) {
          bounds.extend([
            item.routeSummary.centroid.longitude,
            item.routeSummary.centroid.latitude,
          ]);
        }
        map.fitBounds(bounds, { duration: 0, maxZoom: 11, padding: 48 });
      }
    };
    void updateMarkers();
    return () => {
      cancelled = true;
    };
  }, [items, readyVersion, selectedId]);

  if (failed) {
    return (
      <div className="grid h-72 place-items-center border bg-muted p-5 text-sm" role="alert">
        Không thể tải bản đồ. Bạn vẫn có thể duyệt các mẫu trong danh sách.
      </div>
    );
  }
  return (
    <div aria-label="Bản đồ vị trí các mẫu kế hoạch" className="h-72 border" ref={containerRef} />
  );
}
