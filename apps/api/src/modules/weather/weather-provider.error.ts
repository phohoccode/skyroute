import type { WeatherProviderName } from './weather-provider.contract';

export const weatherProviderErrorCodes = [
  'WEATHER_PROVIDER_REQUEST_INVALID',
  'WEATHER_PROVIDER_UNAVAILABLE',
  'WEATHER_PROVIDER_TIMEOUT',
  'WEATHER_PROVIDER_RATE_LIMITED',
  'WEATHER_FORECAST_UNAVAILABLE',
  'WEATHER_FORECAST_TIME_UNSUPPORTED',
  'WEATHER_PROVIDER_RESPONSE_INVALID',
  'WEATHER_PROVIDER_CONFIGURATION_INVALID',
] as const;

export type WeatherProviderErrorCode = (typeof weatherProviderErrorCodes)[number];

type WeatherProviderErrorOptions = Readonly<{
  cause?: unknown;
  provider: WeatherProviderName;
  retryAfterSeconds?: number;
  statusCode?: number;
}>;

const safeMessages: Readonly<Record<WeatherProviderErrorCode, string>> = {
  WEATHER_PROVIDER_REQUEST_INVALID: 'The weather request is invalid.',
  WEATHER_PROVIDER_UNAVAILABLE: 'Weather data is temporarily unavailable. Try again later.',
  WEATHER_PROVIDER_TIMEOUT: 'Weather data did not respond in time. Try again later.',
  WEATHER_PROVIDER_RATE_LIMITED: 'Weather data is temporarily rate limited. Try again later.',
  WEATHER_FORECAST_UNAVAILABLE: 'Weather forecast data is unavailable for the requested time.',
  WEATHER_FORECAST_TIME_UNSUPPORTED: 'The requested forecast time is outside the supported range.',
  WEATHER_PROVIDER_RESPONSE_INVALID: 'Weather data could not be validated safely.',
  WEATHER_PROVIDER_CONFIGURATION_INVALID: 'Weather provider configuration is invalid.',
};

const retryableCodes = new Set<WeatherProviderErrorCode>([
  'WEATHER_PROVIDER_UNAVAILABLE',
  'WEATHER_PROVIDER_TIMEOUT',
  'WEATHER_PROVIDER_RATE_LIMITED',
]);

export class WeatherProviderError extends Error {
  public readonly code: WeatherProviderErrorCode;
  public readonly provider: WeatherProviderName;
  public readonly retryable: boolean;
  public readonly retryAfterSeconds: number | undefined;
  public readonly statusCode: number | undefined;

  public constructor(code: WeatherProviderErrorCode, options: WeatherProviderErrorOptions) {
    super(safeMessages[code], { cause: options.cause });
    this.name = 'WeatherProviderError';
    this.code = code;
    this.provider = options.provider;
    this.retryable = retryableCodes.has(code);
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.statusCode = options.statusCode;
  }
}
