import type { ConfigType } from '@nestjs/config';
import { describe, expect, it } from 'vitest';

import type { weatherConfig } from '@api/config/weather.config';
import { OpenMeteoWeatherProvider } from '@api/modules/weather/open-meteo-weather.provider';
import { WeatherProviderRegistry } from '@api/modules/weather/weather-provider.registry';

const config = {
  apiBaseUrl: 'http://weather.fixture.test/v1/forecast',
  cacheTtlSeconds: 900,
  fetchConcurrency: 2,
  maxSamplePoints: 6,
  provider: 'OPEN_METEO',
  requestTimeoutMs: 5000,
} as ConfigType<typeof weatherConfig>;

describe('WeatherProviderRegistry', () => {
  it('selects the single centrally configured provider without a fallback chain', () => {
    const provider = new OpenMeteoWeatherProvider(config, () => Promise.resolve(new Response()));
    const registry = new WeatherProviderRegistry(provider, config);

    expect(registry.getActiveProvider()).toBe(provider);
    expect(registry.getActiveProvider().capabilities).toMatchObject({
      maxForecastHorizonHours: 384,
      supportsHistoricalWeather: false,
      temporalResolutionMinutes: 60,
    });
  });
});
