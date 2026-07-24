import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService, type ConfigType } from '@nestjs/config';
import { z } from 'zod';

import { terrainConfig } from '@api/config/terrain.config';
import {
  ProviderExecutionService,
  ProviderExecutionTimeoutError,
} from '@api/common/operations/provider-execution.service';

import {
  freezeElevationResult,
  type ElevationProvider,
  type ElevationProviderCapabilities,
  type ElevationProviderRequest,
  type NormalizedElevationResult,
} from './elevation-provider.contract';
import { ElevationProviderError } from './elevation-provider.error';
import { validateElevationProviderRequest } from './elevation-request.validation';

const responseLimitBytes = 100_000;
const maxBatchSize = 100;
const openMeteoElevationResponseSchema = z.object({
  elevation: z.array(z.number().finite().nullable()),
});

export type ElevationFetch = (input: URL, init?: RequestInit) => Promise<Response>;
type ElevationClock = Readonly<{ now: () => Date }>;

export const ELEVATION_FETCH = Symbol('ELEVATION_FETCH');
export const ELEVATION_CLOCK = Symbol('ELEVATION_CLOCK');

const elevationClock: ElevationClock = { now: () => new Date() };

function retryAfter(response: Response): number | undefined {
  const value = response.headers.get('retry-after');
  return value !== null && /^\d+$/.test(value) ? Number(value) : undefined;
}

@Injectable()
export class OpenMeteoElevationProvider implements ElevationProvider {
  public readonly name = 'OPEN_METEO' as const;
  public readonly capabilities: ElevationProviderCapabilities = Object.freeze({
    adapterVersion: 'open-meteo-elevation-v1',
    attributionRequired: true,
    coverageDescription: 'Global Copernicus DEM GLO-90 coverage, subject to source availability.',
    horizontalResolutionMeters: 90,
    licenseUrl: 'https://open-meteo.com/en/license',
    maxBatchSize,
    providerDisplayName: 'Open-Meteo Elevation API',
    sourceDataset: 'Copernicus DEM 2021 GLO-90',
    sourceUrl: 'https://open-meteo.com/en/docs/elevation-api',
    supportsBatch: true,
    timeoutRecommendationMs: 5_000,
    verticalDatum: 'PROVIDER_DEFINED',
  });

  public constructor(
    @Inject(terrainConfig.KEY) private readonly config: ConfigType<typeof terrainConfig>,
    @Inject(ELEVATION_FETCH) private readonly elevationFetch: ElevationFetch,
    @Inject(ELEVATION_CLOCK) private readonly clock: ElevationClock = elevationClock,
    @Optional() private readonly execution?: ProviderExecutionService,
    @Optional() private readonly nestConfig?: ConfigService,
  ) {}

  public async getElevations(
    request: ElevationProviderRequest,
  ): Promise<NormalizedElevationResult> {
    const validated = validateElevationProviderRequest(request, this.capabilities.maxBatchSize);
    const retryPolicy = this.nestConfig?.get<
      Readonly<{
        baseDelayMs: number;
        maxAttempts: number;
        maxDelayMs: number;
        totalBudgetMs: number;
      }>
    >('runtimeOperations.provider') ?? {
      baseDelayMs: 250,
      maxAttempts: 3,
      maxDelayMs: 2_000,
      totalBudgetMs: 15_000,
    };
    const payload = await (this.execution ?? new ProviderExecutionService())
      .execute(
        {
          baseDelayMs: retryPolicy.baseDelayMs,
          maxAttempts:
            this.execution === undefined && this.nestConfig === undefined
              ? 1
              : retryPolicy.maxAttempts,
          maxDelayMs: retryPolicy.maxDelayMs,
          operation: 'elevation',
          provider: this.name,
          timeoutMs: this.config.requestTimeoutMs,
          totalBudgetMs: retryPolicy.totalBudgetMs,
        },
        async (signal) =>
          this.parseResponse(await this.requestElevations({ ...validated, signal })),
        (error) =>
          error instanceof ElevationProviderError
            ? {
                code: error.code,
                retryAfterMs:
                  error.retryAfterSeconds === undefined
                    ? undefined
                    : error.retryAfterSeconds * 1_000,
                retryable: error.retryable,
              }
            : {
                code:
                  error instanceof ProviderExecutionTimeoutError
                    ? 'ELEVATION_PROVIDER_TIMEOUT'
                    : 'ELEVATION_PROVIDER_UNAVAILABLE',
                retryable: true,
              },
        validated.signal,
      )
      .catch((error: unknown) => {
        if (error instanceof ProviderExecutionTimeoutError) {
          throw new ElevationProviderError('ELEVATION_PROVIDER_TIMEOUT', {
            cause: error,
            provider: this.name,
          });
        }
        throw error;
      });
    if (payload.elevation.length !== validated.points.length) {
      throw new ElevationProviderError('ELEVATION_PROVIDER_RESPONSE_INVALID', {
        provider: this.name,
      });
    }
    const fetchedAt = this.clock.now().toISOString();
    return freezeElevationResult(
      validated.points.map((point, index) => {
        const elevationMeters = payload.elevation[index];
        if (elevationMeters === undefined) {
          throw new ElevationProviderError('ELEVATION_PROVIDER_RESPONSE_INVALID', {
            provider: this.name,
          });
        }
        return {
          elevationMeters,
          fetchedAt,
          provider: this.name,
          providerCoordinate: null,
          providerVersion: this.capabilities.adapterVersion,
          quality: {
            horizontalResolutionMeters: this.capabilities.horizontalResolutionMeters,
            sourceDataset: this.capabilities.sourceDataset,
          },
          requestedLatitude: point.latitude,
          requestedLongitude: point.longitude,
          sampleKey: point.sampleKey,
          status: elevationMeters === null ? 'NO_DATA' : 'SUCCESS',
          verticalDatum: this.capabilities.verticalDatum,
        } as const;
      }),
    );
  }

  private async requestElevations(request: ElevationProviderRequest): Promise<Response> {
    const url = new URL(this.config.apiBaseUrl);
    url.searchParams.set('latitude', request.points.map((point) => point.latitude).join(','));
    url.searchParams.set('longitude', request.points.map((point) => point.longitude).join(','));
    const controller = new AbortController();
    let timedOut = false;
    const abortCaller = (): void => controller.abort();
    request.signal?.addEventListener('abort', abortCaller, { once: true });
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.config.requestTimeoutMs);
    try {
      const response = await this.elevationFetch(url, {
        headers: { accept: 'application/json' },
        signal: controller.signal,
      });
      if (response.status === 429) {
        throw new ElevationProviderError('ELEVATION_PROVIDER_RATE_LIMITED', {
          provider: this.name,
          retryAfterSeconds: retryAfter(response),
          statusCode: response.status,
        });
      }
      if (response.status === 401 || response.status === 403) {
        throw new ElevationProviderError('ELEVATION_PROVIDER_CONFIGURATION_INVALID', {
          provider: this.name,
          statusCode: response.status,
        });
      }
      if (response.status >= 500) {
        throw new ElevationProviderError('ELEVATION_PROVIDER_UNAVAILABLE', {
          provider: this.name,
          statusCode: response.status,
        });
      }
      if (!response.ok) {
        throw new ElevationProviderError('ELEVATION_DATA_UNAVAILABLE', {
          provider: this.name,
          statusCode: response.status,
        });
      }
      return response;
    } catch (error: unknown) {
      if (error instanceof ElevationProviderError) throw error;
      throw new ElevationProviderError(
        timedOut ? 'ELEVATION_PROVIDER_TIMEOUT' : 'ELEVATION_PROVIDER_UNAVAILABLE',
        { cause: error, provider: this.name },
      );
    } finally {
      clearTimeout(timeout);
      request.signal?.removeEventListener('abort', abortCaller);
    }
  }

  private async parseResponse(
    response: Response,
  ): Promise<z.infer<typeof openMeteoElevationResponseSchema>> {
    const contentLength = response.headers.get('content-length');
    if (contentLength !== null && Number(contentLength) > responseLimitBytes) {
      throw new ElevationProviderError('ELEVATION_PROVIDER_RESPONSE_INVALID', {
        provider: this.name,
      });
    }
    if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
      throw new ElevationProviderError('ELEVATION_PROVIDER_RESPONSE_INVALID', {
        provider: this.name,
      });
    }
    try {
      const body = await response.text();
      if (Buffer.byteLength(body, 'utf8') > responseLimitBytes) {
        throw new ElevationProviderError('ELEVATION_PROVIDER_RESPONSE_INVALID', {
          provider: this.name,
        });
      }
      const parsed = openMeteoElevationResponseSchema.safeParse(JSON.parse(body) as unknown);
      if (!parsed.success) {
        throw new ElevationProviderError('ELEVATION_PROVIDER_RESPONSE_INVALID', {
          provider: this.name,
        });
      }
      return parsed.data;
    } catch (error: unknown) {
      if (error instanceof ElevationProviderError) throw error;
      throw new ElevationProviderError('ELEVATION_PROVIDER_RESPONSE_INVALID', {
        cause: error,
        provider: this.name,
      });
    }
  }
}

export const defaultElevationFetch: ElevationFetch = (input, init) => fetch(input, init);
export const defaultElevationClock = elevationClock;
