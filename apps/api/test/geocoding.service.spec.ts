import { describe, expect, it, vi } from 'vitest';

import type { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import type { geocodingConfig } from '@api/config/geocoding.config';
import type {
  GeocodingProvider,
  GeocodingProviderCandidate,
} from '@api/modules/geocoding/geocoding.contract';
import { GeocodingProviderError } from '@api/modules/geocoding/geocoding-provider.error';
import { GeocodingService } from '@api/modules/geocoding/geocoding.service';
import type { ConfigType } from '@nestjs/config';

const configuredGeocoding = {
  apiBaseUrl: 'https://api.maptiler.com/geocoding',
  apiKey: 'server-only-key',
  countryBias: 'vn',
  provider: 'MAPTILER',
  requestTimeoutMs: 5_000,
} as ConfigType<typeof geocodingConfig>;

function createService(
  provider: Pick<GeocodingProvider, 'search'> & Partial<Pick<GeocodingProvider, 'reverse'>>,
  config: ConfigType<typeof geocodingConfig> = configuredGeocoding,
) {
  const log = vi.fn();
  const warn = vi.fn();
  const logger = { log, warn } as unknown as StructuredLoggerService;
  const completeProvider: GeocodingProvider = {
    reverse: provider.reverse ?? vi.fn().mockResolvedValue({ attributions: [], items: [] }),
    search: provider.search,
  };
  return { log, service: new GeocodingService(completeProvider, config, logger), warn };
}

function candidate(
  overrides: Partial<GeocodingProviderCandidate> = {},
): GeocodingProviderCandidate {
  return {
    country: 'Việt Nam',
    district: 'Ba Đình',
    displayName: 'Lăng Chủ tịch Hồ Chí Minh, Ba Đình, Hà Nội, Việt Nam',
    id: 'maptiler:poi.mausoleum',
    latitude: 21.0367,
    locality: 'Hà Nội',
    longitude: 105.8346,
    name: 'Lăng Chủ tịch Hồ Chí Minh',
    providerPosition: 0,
    providerRelevance: 0.9,
    region: 'Hà Nội',
    type: 'poi',
    ...overrides,
  };
}

const providerResponse = (candidates: readonly GeocodingProviderCandidate[]) => ({
  attributions: [{ label: 'MapTiler', url: 'https://www.maptiler.com/copyright/' }],
  candidates,
});

describe('GeocodingService', () => {
  it('uses a larger strict Vietnam candidate request and omits proximity for a specific place', async () => {
    const search = vi
      .fn<GeocodingProvider['search']>()
      .mockResolvedValue(providerResponse([candidate()]));
    const { service } = createService({ search });
    const result = await service.search({
      lat: 10.77,
      limit: 5,
      lng: 106.7,
      q: 'Lăng Chủ tịch Hồ Chí Minh, Ba Đình, Hà Nội',
    });

    expect(search).toHaveBeenCalledWith({
      autocomplete: true,
      country: 'vn',
      fuzzyMatch: false,
      limit: 10,
      query: 'Lăng Chủ tịch Hồ Chí Minh, Ba Đình, Hà Nội',
    });
    expect(search).toHaveBeenCalledOnce();
    expect(result.items[0]).toMatchObject({ id: 'maptiler:poi.mausoleum' });
    expect(result.items[0]).not.toHaveProperty('providerRelevance');
  });

  it('uses viewport proximity only for a generic query', async () => {
    const search = vi.fn<GeocodingProvider['search']>().mockResolvedValue(
      providerResponse([
        candidate({
          district: 'Quận 1',
          displayName: 'Công viên gần, Quận 1, Thành phố Hồ Chí Minh',
          id: 'maptiler:poi.near',
          latitude: 10.78,
          locality: 'Thành phố Hồ Chí Minh',
          longitude: 106.7,
          name: 'Công viên gần',
          region: 'Thành phố Hồ Chí Minh',
        }),
        candidate({
          district: 'Ba Đình',
          displayName: 'Công viên xa, Hà Nội',
          id: 'maptiler:poi.far',
          latitude: 21.03,
          longitude: 105.83,
          name: 'Công viên xa',
        }),
        candidate({ id: 'maptiler:poi.third', name: 'Công viên khác' }),
      ]),
    );
    const { service } = createService({ search });

    const result = await service.search({
      lat: 10.77,
      limit: 5,
      lng: 106.7,
      q: 'công viên',
    });

    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({ latitude: 10.77, longitude: 106.7 }),
    );
    expect(result.items[0]?.id).toBe('maptiler:poi.near');
  });

  it('preserves an explicit international country opt-out without opening global fallback', async () => {
    const paris = candidate({
      country: 'France',
      district: null,
      displayName: 'Paris, France',
      id: 'maptiler:paris',
      locality: 'Paris',
      name: 'Paris',
      region: 'Île-de-France',
      type: 'municipality',
    });
    const search = vi
      .fn<GeocodingProvider['search']>()
      .mockResolvedValue(providerResponse([paris]));
    const { service } = createService({ search });

    await service.search({ country: 'fr', limit: 5, q: 'Paris' });

    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({ country: 'fr', fuzzyMatch: false }),
    );
    expect(search).toHaveBeenCalledOnce();
  });

  it('runs one fuzzy fallback only after an insufficient strict success and deduplicates results', async () => {
    const intended = candidate();
    const search = vi
      .fn<GeocodingProvider['search']>()
      .mockResolvedValueOnce(providerResponse([]))
      .mockResolvedValueOnce(providerResponse([intended, { ...intended, providerPosition: 2 }]));
    const { service } = createService({ search });

    const result = await service.search({ limit: 6, q: 'lang chu tich ho chi mih' });

    expect(search).toHaveBeenCalledTimes(2);
    expect(search.mock.calls[0]?.[0]).toMatchObject({
      autocomplete: true,
      country: 'vn',
      fuzzyMatch: false,
      limit: 10,
    });
    expect(search.mock.calls[1]?.[0]).toMatchObject({
      autocomplete: false,
      country: 'vn',
      fuzzyMatch: true,
      limit: 10,
    });
    expect(search.mock.calls[1]?.[0]).not.toHaveProperty('latitude');
    expect(result.items).toHaveLength(1);
  });

  it('uses a generic leading-name fallback for comma-separated administrative context', async () => {
    const search = vi
      .fn<GeocodingProvider['search']>()
      .mockResolvedValueOnce(
        providerResponse([
          candidate({
            district: 'Quận 1',
            displayName: 'Hồ Chí Minh, Thành phố Hồ Chí Minh',
            id: 'maptiler:weak',
            locality: 'Thành phố Hồ Chí Minh',
            name: 'Hồ Chí Minh',
            region: 'Thành phố Hồ Chí Minh',
          }),
        ]),
      )
      .mockResolvedValueOnce(providerResponse([candidate()]));
    const { service } = createService({ search });

    const result = await service.search({
      lat: 10.77,
      limit: 6,
      lng: 106.7,
      q: 'Lăng Chủ tịch Hồ Chí Minh, Ba Đình, Hà Nội',
    });

    expect(search.mock.calls[1]?.[0]).toMatchObject({
      fuzzyMatch: true,
      query: 'Lăng Chủ tịch Hồ Chí Minh',
      types: ['poi'],
    });
    expect(result.items[0]?.id).toBe('maptiler:poi.mausoleum');
  });

  it('forwards canonical coordinates to reverse geocoding', async () => {
    const reverse = vi.fn<GeocodingProvider['reverse']>().mockResolvedValue({
      attributions: [],
      items: [],
    });
    const { service } = createService({ reverse, search: vi.fn() });

    await service.reverse({ latitude: 10.77, longitude: 106.7 });

    expect(reverse).toHaveBeenCalledWith({ latitude: 10.77, longitude: 106.7 });
  });

  it('maps provider details to a safe public service-unavailable response', async () => {
    const search = vi.fn().mockRejectedValue(new Error('api_key=secret raw upstream response'));
    const { service, warn } = createService({ search });
    await expect(service.search({ limit: 5, q: 'Bãi Sau' })).rejects.toSatisfy((error: unknown) => {
      expect(error).toMatchObject({
        response: {
          code: 'GEOCODING_UNAVAILABLE',
          message: 'Place search is temporarily unavailable',
        },
        status: 503,
      });
      expect(JSON.stringify(error)).not.toContain('api_key=secret');
      return true;
    });
    expect(warn).toHaveBeenCalledWith(
      'Geocoding provider request failed',
      expect.objectContaining({
        failureType: 'GEOCODING_PROVIDER_UNEXPECTED_ERROR',
        provider: 'MAPTILER',
      }),
      'GeocodingService',
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain('api_key=secret');
    expect(search).toHaveBeenCalledOnce();
  });

  it('logs a safe classified provider failure with correlation-aware structured logging', async () => {
    const { service, warn } = createService({
      search: vi
        .fn()
        .mockRejectedValue(
          new GeocodingProviderError('GEOCODING_PROVIDER_AUTH_FAILED', { statusCode: 403 }),
        ),
    });
    await expect(service.search({ limit: 5, q: 'Bãi Sau' })).rejects.toMatchObject({ status: 503 });
    expect(warn).toHaveBeenCalledWith(
      'Geocoding provider request failed',
      expect.objectContaining({
        failureType: 'GEOCODING_PROVIDER_AUTH_FAILED',
        provider: 'MAPTILER',
        statusCode: 403,
      }),
      'GeocodingService',
    );
  });

  it('reports whether geocoding is configured at startup without logging the key', () => {
    const configured = createService({ search: vi.fn() });
    configured.service.onModuleInit();
    expect(configured.log).toHaveBeenCalledWith(
      'Geocoding provider configuration loaded',
      expect.objectContaining({ configured: true, hostname: 'api.maptiler.com' }),
      'GeocodingService',
    );
    expect(JSON.stringify(configured.log.mock.calls)).not.toContain('server-only-key');

    const missing = createService({ search: vi.fn() }, { ...configuredGeocoding, apiKey: '' });
    missing.service.onModuleInit();
    expect(missing.warn).toHaveBeenCalledWith(
      'Geocoding provider is not configured; place search will be unavailable',
      expect.objectContaining({ configured: false, hostname: 'api.maptiler.com' }),
      'GeocodingService',
    );
  });
});
