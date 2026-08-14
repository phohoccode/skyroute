import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { z } from 'zod';

import { geocodingConfig } from '@api/config/geocoding.config';

import {
  type GeocodingProvider,
  type GeocodingProviderCandidate,
  type GeocodingProviderSearchResponse,
  type GeocodingReverseInput,
  type GeocodingSearchInput,
  type GeocodingSearchItem,
  type GeocodingSearchResponse,
} from './geocoding.contract';
import { GeocodingProviderError } from './geocoding-provider.error';

const responseLimitBytes = 512_000;
const mapTilerContextSchema = z.object({ id: z.string(), text: z.string().trim().min(1) });
const mapTilerFeatureSchema = z.object({
  center: z.tuple([z.number().finite().min(-180).max(180), z.number().finite().min(-90).max(90)]),
  context: z.array(mapTilerContextSchema).optional(),
  id: z.string().trim().min(1),
  matching_text: z.string().trim().min(1).optional(),
  place_name: z.string().trim().min(1),
  place_type: z.array(z.string().trim().min(1)).optional(),
  relevance: z.number().finite().min(0).max(1).optional(),
  text: z.string().trim().min(1),
});
const mapTilerResponseSchema = z.object({ features: z.array(mapTilerFeatureSchema).max(100) });
const safeNetworkCodes = new Set([
  'EAI_AGAIN',
  'ECONNREFUSED',
  'ECONNRESET',
  'ENETUNREACH',
  'ENOTFOUND',
  'ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT',
]);

export type GeocodingFetch = (input: URL, init?: RequestInit) => Promise<Response>;
export const GEOCODING_FETCH = Symbol('GEOCODING_FETCH');

function contextValue(
  feature: z.infer<typeof mapTilerFeatureSchema>,
  prefixes: readonly string[],
): string | null {
  const ownType = feature.place_type?.find((type) => prefixes.includes(type));
  if (ownType !== undefined) return feature.text;
  return (
    feature.context?.find((item) => prefixes.some((prefix) => item.id.startsWith(`${prefix}.`)))
      ?.text ?? null
  );
}

function normalizeFeature(
  feature: z.infer<typeof mapTilerFeatureSchema>,
  providerPosition: number,
): GeocodingProviderCandidate {
  return {
    country: contextValue(feature, ['country']),
    district: contextValue(feature, ['municipal_district', 'county']),
    displayName: feature.place_name,
    id: `maptiler:${feature.id}`,
    latitude: feature.center[1],
    locality: contextValue(feature, ['locality', 'municipality', 'place']),
    longitude: feature.center[0],
    name: feature.text,
    providerPosition,
    providerRelevance: feature.relevance ?? 0.5,
    region: contextValue(feature, ['region', 'subregion']),
    type: feature.place_type?.[0] ?? null,
  };
}

function toPublicItem(candidate: GeocodingProviderCandidate): GeocodingSearchItem {
  return {
    country: candidate.country,
    district: candidate.district,
    displayName: candidate.displayName,
    id: candidate.id,
    latitude: candidate.latitude,
    locality: candidate.locality,
    longitude: candidate.longitude,
    name: candidate.name,
    region: candidate.region,
    type: candidate.type,
  };
}

function networkCode(error: unknown): string | undefined {
  if (!(error instanceof Error) || !('cause' in error)) return undefined;
  const cause = error.cause;
  if (typeof cause !== 'object' || cause === null || !('code' in cause)) return undefined;
  const code = cause.code;
  return typeof code === 'string' && safeNetworkCodes.has(code) ? code : undefined;
}

@Injectable()
export class MapTilerGeocodingProvider implements GeocodingProvider {
  public constructor(
    @Inject(geocodingConfig.KEY)
    private readonly config: ConfigType<typeof geocodingConfig>,
    @Inject(GEOCODING_FETCH) private readonly geocodingFetch: GeocodingFetch,
  ) {}

  public async search(input: GeocodingSearchInput): Promise<GeocodingProviderSearchResponse> {
    if (this.config.apiKey.length === 0) {
      throw new GeocodingProviderError('GEOCODING_PROVIDER_CONFIGURATION_INVALID');
    }
    const country = input.country ?? this.config.countryBias;
    const payload = await this.parseResponse(
      await this.fetchResponse(this.createSearchUrl(input, country)),
    );
    return this.toProviderResponse(payload);
  }

  public async reverse(input: GeocodingReverseInput): Promise<GeocodingSearchResponse> {
    if (this.config.apiKey.length === 0) {
      throw new GeocodingProviderError('GEOCODING_PROVIDER_CONFIGURATION_INVALID');
    }
    return this.toResponse(
      await this.parseResponse(await this.fetchResponse(this.createReverseUrl(input))),
      1,
    );
  }

  private createSearchUrl(input: GeocodingSearchInput, country?: string): URL {
    const baseUrl = this.config.apiBaseUrl.replace(/\/$/, '');
    const url = new URL(`${baseUrl}/${encodeURIComponent(input.query)}.json`);
    url.searchParams.set('key', this.config.apiKey);
    url.searchParams.set('limit', String(input.limit));
    url.searchParams.set('language', 'vi,en');
    if (country !== undefined && country.length > 0) url.searchParams.set('country', country);
    url.searchParams.set('autocomplete', String(input.autocomplete));
    url.searchParams.set('fuzzyMatch', String(input.fuzzyMatch));
    if (input.types !== undefined && input.types.length > 0) {
      url.searchParams.set('types', input.types.join(','));
    }
    if (input.latitude !== undefined && input.longitude !== undefined) {
      url.searchParams.set('proximity', `${input.longitude},${input.latitude}`);
    }
    return url;
  }

  private createReverseUrl(input: GeocodingReverseInput): URL {
    const baseUrl = this.config.apiBaseUrl.replace(/\/$/, '');
    const url = new URL(`${baseUrl}/${input.longitude},${input.latitude}.json`);
    url.searchParams.set('key', this.config.apiKey);
    url.searchParams.set('limit', '1');
    url.searchParams.set('language', 'vi,en');
    url.searchParams.set('autocomplete', 'false');
    return url;
  }

  private toResponse(
    payload: z.infer<typeof mapTilerResponseSchema>,
    limit: number,
  ): GeocodingSearchResponse {
    const candidates = this.toProviderResponse(payload).candidates.slice(0, limit);
    return {
      attributions: this.attributions(),
      items: candidates.map(toPublicItem),
    };
  }

  private toProviderResponse(
    payload: z.infer<typeof mapTilerResponseSchema>,
  ): GeocodingProviderSearchResponse {
    return {
      attributions: this.attributions(),
      candidates: payload.features.map((feature, index) => normalizeFeature(feature, index)),
    };
  }

  private attributions(): GeocodingSearchResponse['attributions'] {
    return [
      { label: 'MapTiler', url: 'https://www.maptiler.com/copyright/' },
      { label: 'OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' },
    ];
  }

  private async fetchResponse(url: URL): Promise<Response> {
    const controller = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.config.requestTimeoutMs);
    try {
      const response = await this.geocodingFetch(url, {
        headers: { accept: 'application/json' },
        signal: controller.signal,
      });
      if (response.status === 401 || response.status === 403) {
        throw new GeocodingProviderError('GEOCODING_PROVIDER_AUTH_FAILED', {
          statusCode: response.status,
        });
      }
      if (response.status === 429) {
        throw new GeocodingProviderError('GEOCODING_PROVIDER_RATE_LIMITED', {
          statusCode: response.status,
        });
      }
      if (!response.ok) {
        throw new GeocodingProviderError('GEOCODING_PROVIDER_UNAVAILABLE', {
          statusCode: response.status,
        });
      }
      return response;
    } catch (error: unknown) {
      if (error instanceof GeocodingProviderError) throw error;
      throw new GeocodingProviderError(
        timedOut ? 'GEOCODING_PROVIDER_TIMEOUT' : 'GEOCODING_PROVIDER_NETWORK_ERROR',
        { cause: error, networkCode: networkCode(error) },
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  private async parseResponse(response: Response): Promise<z.infer<typeof mapTilerResponseSchema>> {
    const contentLength = response.headers.get('content-length');
    if (contentLength !== null && Number(contentLength) > responseLimitBytes) {
      throw new GeocodingProviderError('GEOCODING_PROVIDER_RESPONSE_INVALID');
    }
    if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
      throw new GeocodingProviderError('GEOCODING_PROVIDER_RESPONSE_INVALID');
    }
    let value: unknown;
    try {
      const body = await response.text();
      if (Buffer.byteLength(body, 'utf8') > responseLimitBytes) {
        throw new GeocodingProviderError('GEOCODING_PROVIDER_RESPONSE_INVALID');
      }
      value = JSON.parse(body) as unknown;
    } catch (error: unknown) {
      if (error instanceof GeocodingProviderError) throw error;
      throw new GeocodingProviderError('GEOCODING_PROVIDER_RESPONSE_INVALID', { cause: error });
    }
    const parsed = mapTilerResponseSchema.safeParse(value);
    if (!parsed.success) {
      throw new GeocodingProviderError('GEOCODING_PROVIDER_RESPONSE_INVALID');
    }
    return parsed.data;
  }
}

export const defaultGeocodingFetch: GeocodingFetch = (input, init) => fetch(input, init);
