export type GeocodingProviderErrorCode =
  | 'GEOCODING_PROVIDER_AUTH_FAILED'
  | 'GEOCODING_PROVIDER_CONFIGURATION_INVALID'
  | 'GEOCODING_PROVIDER_NETWORK_ERROR'
  | 'GEOCODING_PROVIDER_RATE_LIMITED'
  | 'GEOCODING_PROVIDER_RESPONSE_INVALID'
  | 'GEOCODING_PROVIDER_TIMEOUT'
  | 'GEOCODING_PROVIDER_UNAVAILABLE';

export class GeocodingProviderError extends Error {
  public constructor(
    public readonly code: GeocodingProviderErrorCode,
    options: Readonly<{ cause?: unknown; networkCode?: string; statusCode?: number }> = {},
  ) {
    super(code, { cause: options.cause });
    this.name = 'GeocodingProviderError';
    this.networkCode = options.networkCode;
    this.statusCode = options.statusCode;
  }

  public readonly networkCode: string | undefined;
  public readonly statusCode: number | undefined;
}
