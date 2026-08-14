import type { ConfigType } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';

import type { geocodingConfig } from '@api/config/geocoding.config';
import {
  MapTilerGeocodingProvider,
  type GeocodingFetch,
} from '@api/modules/geocoding/maptiler-geocoding.provider';
import { GeocodingProviderError } from '@api/modules/geocoding/geocoding-provider.error';

const config = {
  apiBaseUrl: 'https://geocoding.fixture.test/geocoding',
  apiKey: 'server-only-key',
  countryBias: 'vn',
  provider: 'MAPTILER',
  requestTimeoutMs: 20,
} as ConfigType<typeof geocodingConfig>;

function response(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: { 'content-type': 'application/json', ...init.headers },
  });
}

function fixture() {
  return {
    features: [
      {
        center: [106.6983, 10.7725],
        context: [
          { id: 'municipal_district.quan-1', text: 'Quận 1' },
          { id: 'place.hcm', text: 'Ho Chi Minh City' },
          { id: 'region.south', text: 'Southern Vietnam' },
          { id: 'country.vn', text: 'Vietnam' },
        ],
        id: 'poi.ben-thanh',
        place_name: 'Ben Thanh Market, Ho Chi Minh City, Vietnam',
        place_type: ['poi'],
        relevance: 0.92,
        text: 'Ben Thanh Market',
      },
      {
        center: [106.6983, 10.7725],
        context: [],
        id: 'poi.duplicate',
        place_name: 'Ben Thanh Market, Ho Chi Minh City, Vietnam',
        place_type: ['poi'],
        text: 'Ben Thanh Market',
      },
    ],
  };
}

describe('MapTilerGeocodingProvider', () => {
  it('keeps the key server-side and normalizes a proximity-biased search', async () => {
    const fetcher = vi.fn<GeocodingFetch>().mockResolvedValue(response(fixture()));
    const provider = new MapTilerGeocodingProvider(config, fetcher);

    const result = await provider.search({
      autocomplete: true,
      fuzzyMatch: false,
      latitude: 10.77,
      limit: 5,
      longitude: 106.7,
      query: 'Ben Thanh',
      types: ['poi', 'address'],
    });

    const url = fetcher.mock.calls[0]?.[0];
    expect(url?.pathname).toBe('/geocoding/Ben%20Thanh.json');
    expect(url?.searchParams.get('key')).toBe('server-only-key');
    expect(url?.searchParams.get('country')).toBe('vn');
    expect(url?.searchParams.get('proximity')).toBe('106.7,10.77');
    expect(url?.searchParams.get('language')).toBe('vi,en');
    expect(url?.searchParams.get('fuzzyMatch')).toBe('false');
    expect(url?.searchParams.get('types')).toBe('poi,address');
    expect(url?.searchParams.has('bbox')).toBe(false);
    expect(result.candidates).toHaveLength(2);
    expect(result.candidates[0]).toEqual(
      expect.objectContaining({
        country: 'Vietnam',
        district: 'Quận 1',
        displayName: 'Ben Thanh Market, Ho Chi Minh City, Vietnam',
        id: 'maptiler:poi.ben-thanh',
        latitude: 10.7725,
        locality: 'Ho Chi Minh City',
        longitude: 106.6983,
        name: 'Ben Thanh Market',
        providerPosition: 0,
        providerRelevance: 0.92,
        region: 'Southern Vietnam',
      }),
    );
    expect(JSON.stringify(result)).not.toContain('server-only-key');
  });

  it('encodes Vietnamese and reserved characters in the provider path', async () => {
    const fetcher = vi.fn<GeocodingFetch>().mockResolvedValue(response(fixture()));
    const provider = new MapTilerGeocodingProvider(config, fetcher);
    const query = "Bãi Sau & Cửa Lấp/Phước Tỉnh's";
    await provider.search({ autocomplete: true, fuzzyMatch: false, limit: 5, query });
    expect(fetcher.mock.calls[0]?.[0].pathname).toBe(
      `/geocoding/${encodeURIComponent(query)}.json`,
    );
  });

  it('requests one canonical reverse-geocoding result without autocomplete', async () => {
    const fetcher = vi.fn<GeocodingFetch>().mockResolvedValue(response(fixture()));
    const provider = new MapTilerGeocodingProvider(config, fetcher);

    const result = await provider.reverse({ latitude: 10.7725, longitude: 106.6983 });

    const url = fetcher.mock.calls[0]?.[0];
    expect(url?.pathname).toBe('/geocoding/106.6983,10.7725.json');
    expect(url?.searchParams.get('limit')).toBe('1');
    expect(url?.searchParams.get('autocomplete')).toBe('false');
    expect(result.items).toHaveLength(1);
  });

  it('keeps an empty Vietnam-scoped result empty without a global fallback', async () => {
    const fetcher = vi
      .fn<GeocodingFetch>()
      .mockImplementation(() => Promise.resolve(response({ features: [] })));
    const provider = new MapTilerGeocodingProvider(config, fetcher);
    await expect(
      provider.search({ autocomplete: true, fuzzyMatch: false, limit: 5, query: 'No match' }),
    ).resolves.toMatchObject({
      candidates: [],
    });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher.mock.calls[0]?.[0].searchParams.get('country')).toBe('vn');
  });

  it.each([
    [401, 'GEOCODING_PROVIDER_AUTH_FAILED'],
    [403, 'GEOCODING_PROVIDER_AUTH_FAILED'],
    [429, 'GEOCODING_PROVIDER_RATE_LIMITED'],
    [503, 'GEOCODING_PROVIDER_UNAVAILABLE'],
  ] as const)('maps status %s to a safe provider error', async (status, code) => {
    const provider = new MapTilerGeocodingProvider(config, () =>
      Promise.resolve(response({ raw: 'provider detail' }, { status })),
    );
    await expect(
      provider.search({ autocomplete: true, fuzzyMatch: false, limit: 5, query: 'Place' }),
    ).rejects.toMatchObject({ code });
  });

  it('classifies provider network failures without exposing the provider URL or key', async () => {
    const cause = Object.assign(new Error('lookup failed'), { code: 'ENOTFOUND' });
    const provider = new MapTilerGeocodingProvider(config, () =>
      Promise.reject(new TypeError('fetch failed', { cause })),
    );
    await expect(
      provider.search({ autocomplete: true, fuzzyMatch: false, limit: 5, query: 'Bãi Sau' }),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toMatchObject({
        code: 'GEOCODING_PROVIDER_NETWORK_ERROR',
        networkCode: 'ENOTFOUND',
      });
      expect(JSON.stringify(error)).not.toContain('server-only-key');
      return true;
    });
  });

  it('rejects malformed, oversized and non-json responses', async () => {
    const malformed = new MapTilerGeocodingProvider(config, () =>
      Promise.resolve(new Response('{bad', { headers: { 'content-type': 'application/json' } })),
    );
    const oversized = new MapTilerGeocodingProvider(config, () =>
      Promise.resolve(
        response(
          {},
          { headers: { 'content-length': '512001', 'content-type': 'application/json' } },
        ),
      ),
    );
    const html = new MapTilerGeocodingProvider(config, () =>
      Promise.resolve(new Response('<html></html>', { headers: { 'content-type': 'text/html' } })),
    );
    await expect(
      malformed.search({ autocomplete: true, fuzzyMatch: false, limit: 5, query: 'Place' }),
    ).rejects.toMatchObject({
      code: 'GEOCODING_PROVIDER_RESPONSE_INVALID',
    });
    await expect(
      oversized.search({ autocomplete: true, fuzzyMatch: false, limit: 5, query: 'Place' }),
    ).rejects.toMatchObject({
      code: 'GEOCODING_PROVIDER_RESPONSE_INVALID',
    });
    await expect(
      html.search({ autocomplete: true, fuzzyMatch: false, limit: 5, query: 'Place' }),
    ).rejects.toMatchObject({
      code: 'GEOCODING_PROVIDER_RESPONSE_INVALID',
    });
  });

  it('times out and never exposes provider secrets in the typed error', async () => {
    const provider = new MapTilerGeocodingProvider(
      config,
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new Error('server-only-key raw provider response')),
          );
        }),
    );
    await expect(
      provider.search({ autocomplete: true, fuzzyMatch: false, limit: 5, query: 'Place' }),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(GeocodingProviderError);
      expect(error).toMatchObject({ code: 'GEOCODING_PROVIDER_TIMEOUT' });
      expect((error as Error).message).not.toContain('server-only-key');
      return true;
    });
  });

  it('fails safely when the server-side API key is missing', async () => {
    const provider = new MapTilerGeocodingProvider({ ...config, apiKey: '' }, vi.fn());
    await expect(
      provider.search({ autocomplete: true, fuzzyMatch: false, limit: 5, query: 'Place' }),
    ).rejects.toMatchObject({
      code: 'GEOCODING_PROVIDER_CONFIGURATION_INVALID',
    });
  });
});
