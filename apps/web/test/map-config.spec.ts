import { describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_MAP_STYLE_URL,
  DEFAULT_VIETNAM_MAP_CENTER,
  DEFAULT_VIETNAM_MAP_ZOOM,
  normalizeNullableNumericStyleProperties,
  resolveMapStyleUrl,
} from '@web/lib/map/map-config';

describe('map configuration', () => {
  it('uses the configured style after trimming it', () => {
    expect(resolveMapStyleUrl(' https://maps.example.test/style.json ')).toBe(
      'https://maps.example.test/style.json',
    );
  });

  it.each([undefined, '', '   '])('uses the detailed public fallback for %s', (value) => {
    expect(resolveMapStyleUrl(value)).toBe(DEFAULT_MAP_STYLE_URL);
  });

  it('keeps the empty-route camera inside Vietnam at a regional zoom', () => {
    const [longitude, latitude] = DEFAULT_VIETNAM_MAP_CENTER;
    expect(longitude).toBeGreaterThanOrEqual(102);
    expect(longitude).toBeLessThanOrEqual(110);
    expect(latitude).toBeGreaterThanOrEqual(8);
    expect(latitude).toBeLessThanOrEqual(24);
    expect(DEFAULT_VIETNAM_MAP_ZOOM).toBeGreaterThanOrEqual(5);
    expect(DEFAULT_VIETNAM_MAP_ZOOM).toBeLessThan(7);
  });

  it('adds numeric fallbacks to nullable fill-extrusion height properties', () => {
    const values = new Map<string, unknown>([
      ['building-3d:fill-extrusion-base', ['get', 'render_min_height']],
      ['building-3d:fill-extrusion-height', ['get', 'render_height']],
    ]);
    const setPaintProperty = vi.fn((layerId: string, property: string, value: unknown) => {
      values.set(`${layerId}:${property}`, value);
    });
    const map = {
      getPaintProperty: (layerId: string, property: string) => values.get(`${layerId}:${property}`),
      getStyle: () => ({ layers: [{ id: 'building-3d', type: 'fill-extrusion' }] }),
      setPaintProperty,
    };

    normalizeNullableNumericStyleProperties(map as never);
    normalizeNullableNumericStyleProperties(map as never);

    expect(setPaintProperty).toHaveBeenCalledTimes(2);
    expect(values.get('building-3d:fill-extrusion-base')).toEqual([
      'coalesce',
      ['get', 'render_min_height'],
      0,
    ]);
    expect(values.get('building-3d:fill-extrusion-height')).toEqual([
      'coalesce',
      ['get', 'render_height'],
      0,
    ]);
  });
});
