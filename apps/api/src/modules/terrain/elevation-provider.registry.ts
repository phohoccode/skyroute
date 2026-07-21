import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';

import { terrainConfig } from '@api/config/terrain.config';

import type { ElevationProvider } from './elevation-provider.contract';
import { OpenMeteoElevationProvider } from './open-meteo-elevation.provider';

export const ACTIVE_ELEVATION_PROVIDER = Symbol('ACTIVE_ELEVATION_PROVIDER');

@Injectable()
export class ElevationProviderRegistry {
  public constructor(
    private readonly openMeteo: OpenMeteoElevationProvider,
    @Inject(terrainConfig.KEY) private readonly config: ConfigType<typeof terrainConfig>,
  ) {}

  public getActiveProvider(): ElevationProvider {
    switch (this.config.provider) {
      case 'OPEN_METEO':
        return this.openMeteo;
    }
  }
}
