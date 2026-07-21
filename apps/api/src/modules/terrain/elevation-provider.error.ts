import type { ElevationProviderName } from './elevation-provider.contract';

export const elevationProviderErrorCodes = [
  'ELEVATION_PROVIDER_REQUEST_INVALID',
  'ELEVATION_PROVIDER_UNAVAILABLE',
  'ELEVATION_PROVIDER_TIMEOUT',
  'ELEVATION_PROVIDER_RATE_LIMITED',
  'ELEVATION_DATA_UNAVAILABLE',
  'ELEVATION_PROVIDER_RESPONSE_INVALID',
  'ELEVATION_PROVIDER_CONFIGURATION_INVALID',
  'ELEVATION_BATCH_LIMIT_EXCEEDED',
  'ELEVATION_SAMPLE_LIMIT_EXCEEDED',
] as const;

export type ElevationProviderErrorCode = (typeof elevationProviderErrorCodes)[number];

type ElevationProviderErrorOptions = Readonly<{
  cause?: unknown;
  provider: ElevationProviderName;
  retryAfterSeconds?: number;
  statusCode?: number;
}>;

const messages: Readonly<Record<ElevationProviderErrorCode, string>> = {
  ELEVATION_PROVIDER_REQUEST_INVALID: 'The elevation request is invalid.',
  ELEVATION_PROVIDER_UNAVAILABLE: 'Elevation data is temporarily unavailable. Try again later.',
  ELEVATION_PROVIDER_TIMEOUT: 'Elevation data did not respond in time. Try again later.',
  ELEVATION_PROVIDER_RATE_LIMITED: 'Elevation data is temporarily rate limited. Try again later.',
  ELEVATION_DATA_UNAVAILABLE: 'Elevation data is unavailable for the requested location.',
  ELEVATION_PROVIDER_RESPONSE_INVALID: 'Elevation data could not be validated safely.',
  ELEVATION_PROVIDER_CONFIGURATION_INVALID: 'Elevation provider configuration is invalid.',
  ELEVATION_BATCH_LIMIT_EXCEEDED: 'The elevation request exceeds the provider batch limit.',
  ELEVATION_SAMPLE_LIMIT_EXCEEDED: 'The route requires more terrain samples than supported.',
};

const retryableCodes = new Set<ElevationProviderErrorCode>([
  'ELEVATION_PROVIDER_UNAVAILABLE',
  'ELEVATION_PROVIDER_TIMEOUT',
  'ELEVATION_PROVIDER_RATE_LIMITED',
]);

export class ElevationProviderError extends Error {
  public readonly code: ElevationProviderErrorCode;
  public readonly provider: ElevationProviderName;
  public readonly retryAfterSeconds: number | undefined;
  public readonly retryable: boolean;
  public readonly statusCode: number | undefined;

  public constructor(code: ElevationProviderErrorCode, options: ElevationProviderErrorOptions) {
    super(messages[code], options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'ElevationProviderError';
    this.code = code;
    this.provider = options.provider;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.retryable = retryableCodes.has(code);
    this.statusCode = options.statusCode;
  }
}
