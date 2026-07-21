import { z } from 'zod';

import type { WeatherProviderRequest } from './weather-provider.contract';
import { WeatherProviderError } from './weather-provider.error';

const coordinateSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
});

const requestSchema = z.object({
  location: coordinateSchema,
  targetForecastAt: z.string().datetime({ offset: true }),
  correlationId: z.string().trim().min(1).max(128).optional(),
  signal: z.instanceof(AbortSignal).optional(),
});

export type ValidatedWeatherProviderRequest = Readonly<{
  location: WeatherProviderRequest['location'];
  targetForecastAt: Date;
  correlationId: string | undefined;
  signal: AbortSignal | undefined;
}>;

export function validateWeatherProviderRequest(
  request: WeatherProviderRequest,
): ValidatedWeatherProviderRequest {
  const parsed = requestSchema.safeParse(request);

  if (!parsed.success) {
    throw new WeatherProviderError('WEATHER_PROVIDER_REQUEST_INVALID', {
      provider: 'OPEN_METEO',
    });
  }

  const targetForecastAt = new Date(parsed.data.targetForecastAt);

  if (!Number.isFinite(targetForecastAt.getTime())) {
    throw new WeatherProviderError('WEATHER_PROVIDER_REQUEST_INVALID', {
      provider: 'OPEN_METEO',
    });
  }

  return {
    location: parsed.data.location,
    targetForecastAt,
    correlationId: parsed.data.correlationId,
    signal: parsed.data.signal,
  };
}
