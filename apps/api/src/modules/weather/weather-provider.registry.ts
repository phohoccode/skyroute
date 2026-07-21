import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';

import { weatherConfig } from '@api/config/weather.config';

import type { WeatherProvider } from './weather-provider.contract';
import { OpenMeteoWeatherProvider } from './open-meteo-weather.provider';

export const ACTIVE_WEATHER_PROVIDER = Symbol('ACTIVE_WEATHER_PROVIDER');

@Injectable()
export class WeatherProviderRegistry {
  public constructor(
    private readonly openMeteo: OpenMeteoWeatherProvider,
    @Inject(weatherConfig.KEY)
    private readonly config: ConfigType<typeof weatherConfig>,
  ) {}

  public getActiveProvider(): WeatherProvider {
    switch (this.config.provider) {
      case 'OPEN_METEO':
        return this.openMeteo;
    }
  }
}
