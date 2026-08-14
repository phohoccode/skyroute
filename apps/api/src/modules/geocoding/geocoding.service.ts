import { Inject, Injectable, ServiceUnavailableException, type OnModuleInit } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';

import { API_ERROR_CODES } from '@api/common/http/api-error-response';
import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import { geocodingConfig } from '@api/config/geocoding.config';

import {
  GEOCODING_PROVIDER,
  type GeocodingProvider,
  type GeocodingReverseInput,
  type GeocodingSearchResponse,
} from './geocoding.contract';
import type { GeocodingSearchQuery } from './geocoding.dto';
import { GeocodingProviderError } from './geocoding-provider.error';
import {
  GEOCODING_PROVIDER_CANDIDATE_LIMIT,
  getGeocodingFallbackQuery,
  getGeocodingFallbackTypes,
  mergeGeocodingCandidates,
  needsGeocodingFallback,
  rankGeocodingCandidates,
  shouldUseGeocodingProximity,
  toPublicGeocodingItem,
} from './geocoding-ranking';

@Injectable()
export class GeocodingService implements OnModuleInit {
  public constructor(
    @Inject(GEOCODING_PROVIDER) private readonly provider: GeocodingProvider,
    @Inject(geocodingConfig.KEY)
    private readonly config: ConfigType<typeof geocodingConfig>,
    private readonly logger: StructuredLoggerService,
  ) {}

  public onModuleInit(): void {
    const url = new URL(this.config.apiBaseUrl);
    const metadata = {
      basePath: url.pathname,
      configured: this.config.apiKey.length > 0,
      hostname: url.hostname,
      provider: this.config.provider,
      timeoutMs: this.config.requestTimeoutMs,
    };
    if (metadata.configured) {
      this.logger.log('Geocoding provider configuration loaded', metadata, GeocodingService.name);
      return;
    }
    this.logger.warn(
      'Geocoding provider is not configured; place search will be unavailable',
      metadata,
      GeocodingService.name,
    );
  }

  public async search(query: GeocodingSearchQuery): Promise<GeocodingSearchResponse> {
    const proximity =
      query.lat !== undefined && query.lng !== undefined && shouldUseGeocodingProximity(query.q)
        ? { latitude: query.lat, longitude: query.lng }
        : null;
    const commonInput = {
      country: query.country ?? this.config.countryBias,
      limit: GEOCODING_PROVIDER_CANDIDATE_LIMIT,
      query: query.q,
    } as const;
    const strict = await this.execute(() =>
      this.provider.search({
        ...commonInput,
        autocomplete: true,
        fuzzyMatch: false,
        ...(proximity === null ? {} : proximity),
      }),
    );
    let candidates = mergeGeocodingCandidates(strict.candidates);
    let ranked = rankGeocodingCandidates(query.q, candidates, proximity);
    let attributions = strict.attributions;

    if (needsGeocodingFallback(ranked, query.limit)) {
      const fallbackTypes = getGeocodingFallbackTypes(query.q);
      const fallback = await this.execute(() =>
        this.provider.search({
          ...commonInput,
          autocomplete: false,
          fuzzyMatch: true,
          query: getGeocodingFallbackQuery(query.q),
          ...(fallbackTypes === undefined ? {} : { types: fallbackTypes }),
        }),
      );
      candidates = mergeGeocodingCandidates(candidates, fallback.candidates);
      ranked = rankGeocodingCandidates(query.q, candidates, proximity);
      attributions = fallback.attributions.length > 0 ? fallback.attributions : attributions;
    }

    return {
      attributions,
      items: ranked.slice(0, query.limit).map(({ candidate }) => toPublicGeocodingItem(candidate)),
    };
  }

  public async reverse(input: GeocodingReverseInput): Promise<GeocodingSearchResponse> {
    return this.execute(() => this.provider.reverse(input));
  }

  private async execute<Result>(operation: () => Promise<Result>): Promise<Result> {
    const startedAt = Date.now();
    try {
      return await operation();
    } catch (error: unknown) {
      this.handleProviderError(error, startedAt);
    }
  }

  private handleProviderError(error: unknown, startedAt: number): never {
    const providerError = error instanceof GeocodingProviderError ? error : undefined;
    this.logger.warn(
      'Geocoding provider request failed',
      {
        durationMs: Date.now() - startedAt,
        failureType: providerError?.code ?? 'GEOCODING_PROVIDER_UNEXPECTED_ERROR',
        networkCode: providerError?.networkCode,
        provider: this.config.provider,
        statusCode: providerError?.statusCode,
      },
      GeocodingService.name,
    );
    throw new ServiceUnavailableException({
      code: API_ERROR_CODES.GEOCODING_UNAVAILABLE,
      message: 'Place search is temporarily unavailable',
    });
  }
}
