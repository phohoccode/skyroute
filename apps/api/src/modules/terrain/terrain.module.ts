import { Module } from '@nestjs/common';

import {
  defaultElevationClock,
  defaultElevationFetch,
  ELEVATION_CLOCK,
  ELEVATION_FETCH,
  OpenMeteoElevationProvider,
} from './open-meteo-elevation.provider';
import {
  ACTIVE_ELEVATION_PROVIDER,
  ElevationProviderRegistry,
} from './elevation-provider.registry';
import { TerrainElevationCollectionService } from './terrain-elevation-collection.service';
import { TerrainAnalysisService } from './terrain-analysis.service';
import { TerrainAnalysisReadService } from './terrain-analysis-read.service';
import { TerrainSamplingService } from './terrain-sampling.service';

@Module({
  providers: [
    { provide: ELEVATION_FETCH, useValue: defaultElevationFetch },
    { provide: ELEVATION_CLOCK, useValue: defaultElevationClock },
    OpenMeteoElevationProvider,
    ElevationProviderRegistry,
    {
      provide: ACTIVE_ELEVATION_PROVIDER,
      inject: [ElevationProviderRegistry],
      useFactory: (registry: ElevationProviderRegistry) => registry.getActiveProvider(),
    },
    TerrainSamplingService,
    TerrainElevationCollectionService,
    TerrainAnalysisService,
    TerrainAnalysisReadService,
  ],
  exports: [
    ACTIVE_ELEVATION_PROVIDER,
    TerrainAnalysisService,
    TerrainAnalysisReadService,
    TerrainElevationCollectionService,
    TerrainSamplingService,
  ],
})
export class TerrainModule {}
