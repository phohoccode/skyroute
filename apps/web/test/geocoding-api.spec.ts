import { describe, expect, it, vi } from 'vitest';

import { geocodingQueryKeys, searchPlaces } from '@web/features/geocoding/api/geocoding-api';

describe('geocoding API client', () => {
  it('sends a bounded query, viewport proximity and abort signal to the authenticated API', async () => {
    const request = vi.fn().mockResolvedValue({ attributions: [], items: [] });
    const controller = new AbortController();

    await searchPlaces(
      request,
      'Chợ Bến Thành',
      { latitude: 10.7769, longitude: 106.7009 },
      controller.signal,
    );

    expect(request).toHaveBeenCalledWith(
      '/geocoding/search?limit=6&q=Ch%E1%BB%A3+B%E1%BA%BFn+Th%C3%A0nh&lat=10.7769&lng=106.7009',
      { signal: controller.signal },
    );
    expect(
      geocodingQueryKeys.search('Chợ Bến Thành', {
        latitude: 10.77694,
        longitude: 106.70094,
      }),
    ).toEqual(['geocoding', 'search', 'Chợ Bến Thành', '10.7769', '106.7009']);
  });

  it('does not invent proximity when the map viewport is unavailable', async () => {
    const request = vi.fn().mockResolvedValue({ attributions: [], items: [] });
    await searchPlaces(request, 'Đà Nẵng', null);
    expect(request).toHaveBeenCalledWith('/geocoding/search?limit=6&q=%C4%90%C3%A0+N%E1%BA%B5ng', {
      signal: undefined,
    });
  });
});
