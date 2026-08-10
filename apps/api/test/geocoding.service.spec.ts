import { describe, expect, it, vi } from 'vitest';

import type { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import type { geocodingConfig } from '@api/config/geocoding.config';
import type { GeocodingProvider } from '@api/modules/geocoding/geocoding.contract';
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

describe('GeocodingService', () => {
  it('forwards only validated canonical input to the provider', async () => {
    const search = vi.fn<GeocodingProvider['search']>().mockResolvedValue({
      attributions: [],
      items: [],
    });
    const { service } = createService({ search });
    await service.search({ country: 'vn', lat: 10.77, limit: 5, lng: 106.7, q: 'Bãi Sau' });
    expect(search).toHaveBeenCalledWith({
      country: 'vn',
      latitude: 10.77,
      limit: 5,
      longitude: 106.7,
      query: 'Bãi Sau',
    });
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
    const { service, warn } = createService({
      search: vi.fn().mockRejectedValue(new Error('api_key=secret raw upstream response')),
    });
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
