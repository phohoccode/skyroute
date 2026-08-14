import { describe, expect, it, vi } from 'vitest';

import { GeocodingController } from '@api/modules/geocoding/geocoding.controller';

describe('GeocodingController', () => {
  it('forwards only the validated search DTO to the application service', async () => {
    const search = vi.fn().mockResolvedValue({ attributions: [], items: [] });
    const controller = new GeocodingController({ search } as never);
    const query = { country: 'vn', lat: 10.77, limit: 6, lng: 106.7, q: 'Chợ Bến Thành' };

    await expect(controller.search(query)).resolves.toEqual({ attributions: [], items: [] });
    expect(search).toHaveBeenCalledWith(query);
  });
});
