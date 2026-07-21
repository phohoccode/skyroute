import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';

import { sha256CanonicalJson } from '@api/modules/analyses/canonical-json';
import type { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { terrainConfig } from '@api/config/terrain.config';

import type {
  ElevationProviderCapabilities,
  NormalizedElevationSample,
} from './elevation-provider.contract';
import { ACTIVE_ELEVATION_PROVIDER } from './elevation-provider.registry';
import { TerrainSamplingService, type TerrainSampleOccurrence } from './terrain-sampling.service';
import type { ElevationProvider } from './elevation-provider.contract';

export type TerrainElevationCollection = Readonly<{
  elevations: ReadonlyMap<string, NormalizedElevationSample>;
  failureCodes: readonly string[];
  providerCapabilities: ElevationProviderCapabilities;
  samples: readonly TerrainSampleOccurrence[];
}>;

export function terrainLocationKey(latitude: number, longitude: number): string {
  return `${latitude.toFixed(7)}:${longitude.toFixed(7)}`;
}

@Injectable()
export class TerrainElevationCollectionService {
  public constructor(
    private readonly sampling: TerrainSamplingService,
    @Inject(ACTIVE_ELEVATION_PROVIDER) private readonly provider: ElevationProvider,
    @Inject(terrainConfig.KEY) private readonly config: ConfigType<typeof terrainConfig>,
  ) {}

  public async collect(
    analysis: Pick<FlightAnalysis, 'id' | 'inputSnapshot'>,
  ): Promise<TerrainElevationCollection> {
    const selection = this.sampling.select(
      analysis,
      this.config.sampleIntervalMeters,
      this.config.maxSamplePoints,
    );
    const locations = new Map<string, { latitude: number; longitude: number; sampleKey: string }>();
    for (const sample of selection.samples) {
      const key = terrainLocationKey(sample.latitude, sample.longitude);
      if (!locations.has(key)) {
        locations.set(key, {
          latitude: sample.latitude,
          longitude: sample.longitude,
          sampleKey: sha256CanonicalJson({ provider: this.provider.name, key }),
        });
      }
    }
    const elevations = new Map<string, NormalizedElevationSample>();
    const failureCodes: string[] = [];
    const points = [...locations.values()];
    for (let start = 0; start < points.length; start += this.provider.capabilities.maxBatchSize) {
      const batch = points.slice(start, start + this.provider.capabilities.maxBatchSize);
      try {
        const result = await this.provider.getElevations({ points: batch });
        for (const sample of result.samples) {
          elevations.set(
            terrainLocationKey(sample.requestedLatitude, sample.requestedLongitude),
            sample,
          );
        }
      } catch (error: unknown) {
        const code =
          error instanceof Error && 'code' in error
            ? String(error.code)
            : 'ELEVATION_PROVIDER_UNAVAILABLE';
        failureCodes.push(code);
        const fetchedAt = new Date().toISOString();
        for (const point of batch) {
          elevations.set(
            terrainLocationKey(point.latitude, point.longitude),
            Object.freeze({
              elevationMeters: null,
              fetchedAt,
              provider: this.provider.name,
              providerCoordinate: null,
              providerVersion: this.provider.capabilities.adapterVersion,
              quality: Object.freeze({
                horizontalResolutionMeters: this.provider.capabilities.horizontalResolutionMeters,
                sourceDataset: this.provider.capabilities.sourceDataset,
              }),
              requestedLatitude: point.latitude,
              requestedLongitude: point.longitude,
              sampleKey: point.sampleKey,
              status: 'FAILED',
              verticalDatum: this.provider.capabilities.verticalDatum,
            }),
          );
        }
      }
    }
    return Object.freeze({
      elevations,
      failureCodes: Object.freeze(failureCodes),
      providerCapabilities: this.provider.capabilities,
      samples: selection.samples,
    });
  }
}
