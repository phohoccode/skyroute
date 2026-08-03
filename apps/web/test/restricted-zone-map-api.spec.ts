import { describe, expect, it, vi } from 'vitest';

import {
  expandRestrictedZoneMapBounds,
  getRestrictedZoneMap,
  normalizeRestrictedZoneMapBounds,
  restrictedZoneMapBoundsContain,
  restrictedZoneMapQueryKeys,
} from '@web/features/restricted-zones/api/restricted-zone-map-api';

describe('restricted-zone map API', () => {
  it('normalizes viewport coordinates without changing their axis order', () => {
    const bounds = normalizeRestrictedZoneMapBounds({
      east: 106.91234567,
      north: 91,
      south: -91,
      west: 105.61234567,
    });

    expect(bounds).toEqual({ east: 106.9124, north: 90, south: -90, west: 105.6123 });
    expect(restrictedZoneMapQueryKeys.viewport(bounds, '2030-01-01T03:00:00.000Z')).toEqual([
      'restricted-zone-map',
      '2030-01-01T03:00:00.000Z',
      105.6123,
      -90,
      106.9124,
      90,
    ]);
  });

  it('coalesces sub-grid bbox noise while expanding every edge outward', () => {
    const first = normalizeRestrictedZoneMapBounds({
      east: 106.91231,
      north: 21.21231,
      south: 20.81239,
      west: 105.61239,
    });
    const noisy = normalizeRestrictedZoneMapBounds({
      east: 106.91232,
      north: 21.21232,
      south: 20.81238,
      west: 105.61238,
    });

    expect(noisy).toEqual(first);
    expect(first).toEqual({ east: 106.9124, north: 21.2124, south: 20.8123, west: 105.6123 });
  });

  it('expands request coverage and detects viewports inside the loaded area', () => {
    const viewport = normalizeRestrictedZoneMapBounds({
      east: 106.9,
      north: 21.2,
      south: 20.8,
      west: 105.6,
    });
    const coverage = expandRestrictedZoneMapBounds(viewport);

    expect(coverage).toEqual({ east: 107.55, north: 21.4, south: 20.6, west: 104.95 });
    expect(
      restrictedZoneMapBoundsContain(coverage, {
        east: 107.1,
        north: 21.3,
        south: 20.9,
        west: 105.8,
      }),
    ).toBe(true);
    expect(
      restrictedZoneMapBoundsContain(coverage, {
        east: 109,
        north: 22,
        south: 20.9,
        west: 107.5,
      }),
    ).toBe(false);
  });

  it('clamps expanded coverage at world bounds', () => {
    expect(expandRestrictedZoneMapBounds({ east: 180, north: 90, south: 80, west: 170 })).toEqual({
      east: 180,
      north: 90,
      south: 75,
      west: 165,
    });
  });

  it('sends bbox and planned flight time to the authenticated USER endpoint', async () => {
    const request = vi.fn().mockResolvedValue({ zones: [] });
    const controller = new AbortController();

    await getRestrictedZoneMap(
      request,
      { east: 106.9, north: 21.2, south: 20.8, west: 105.6 },
      '2030-01-01T03:00:00.000Z',
      controller.signal,
    );

    expect(request).toHaveBeenCalledWith(
      '/restricted-zones/map?east=106.9&effectiveAt=2030-01-01T03%3A00%3A00.000Z&north=21.2&south=20.8&west=105.6',
      { signal: controller.signal },
    );
  });
});
