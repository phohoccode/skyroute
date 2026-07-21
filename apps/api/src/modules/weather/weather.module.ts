import { Module } from '@nestjs/common';

import { ObservabilityModule } from '@api/common/observability.module';

import {
  defaultWeatherClock,
  defaultWeatherFetch,
  OpenMeteoWeatherProvider,
  WEATHER_CLOCK,
  WEATHER_FETCH,
} from './open-meteo-weather.provider';
import { ACTIVE_WEATHER_PROVIDER, WeatherProviderRegistry } from './weather-provider.registry';
import { WeatherAnalysisService } from './weather-analysis.service';
import { WeatherCacheService } from './weather-cache.service';
import { WeatherSamplingService } from './weather-sampling.service';
import { WeatherEvaluationService } from './weather-evaluation.service';
import { WeatherAnalysisReadService } from './weather-analysis-read.service';

@Module({
  imports: [ObservabilityModule],
  providers: [
    { provide: WEATHER_FETCH, useValue: defaultWeatherFetch },
    { provide: WEATHER_CLOCK, useValue: defaultWeatherClock },
    OpenMeteoWeatherProvider,
    WeatherCacheService,
    WeatherSamplingService,
    WeatherAnalysisService,
    WeatherEvaluationService,
    WeatherAnalysisReadService,
    WeatherProviderRegistry,
    {
      provide: ACTIVE_WEATHER_PROVIDER,
      inject: [WeatherProviderRegistry],
      useFactory: (registry: WeatherProviderRegistry) => registry.getActiveProvider(),
    },
  ],
  exports: [
    ACTIVE_WEATHER_PROVIDER,
    WeatherAnalysisService,
    WeatherEvaluationService,
    WeatherAnalysisReadService,
    WeatherProviderRegistry,
  ],
})
export class WeatherModule {}
