export const elevationProviderNames = ['OPEN_METEO'] as const;
export type ElevationProviderName = (typeof elevationProviderNames)[number];

export type ElevationVerticalDatum = 'ELLIPSOID' | 'MSL' | 'PROVIDER_DEFINED' | 'UNKNOWN';
export type ElevationSampleStatus = 'FAILED' | 'NO_DATA' | 'SUCCESS' | 'UNSUPPORTED';

export type ElevationRequestPoint = Readonly<{
  latitude: number;
  longitude: number;
  sampleKey: string;
}>;

export type ElevationProviderRequest = Readonly<{
  points: readonly ElevationRequestPoint[];
  requestContext?: Readonly<{ correlationId?: string }>;
  signal?: AbortSignal;
  verticalDatumExpectation?: ElevationVerticalDatum;
}>;

export type ElevationProviderCapabilities = Readonly<{
  adapterVersion: string;
  attributionRequired: boolean;
  coverageDescription: string;
  horizontalResolutionMeters: number | null;
  licenseUrl: string;
  maxBatchSize: number;
  providerDisplayName: string;
  sourceDataset: string | null;
  sourceUrl: string;
  supportsBatch: boolean;
  timeoutRecommendationMs: number;
  verticalDatum: ElevationVerticalDatum;
}>;

export type NormalizedElevationSample = Readonly<{
  elevationMeters: number | null;
  fetchedAt: string;
  provider: ElevationProviderName;
  providerCoordinate: Readonly<{ latitude: number; longitude: number }> | null;
  providerVersion: string;
  quality: Readonly<{
    horizontalResolutionMeters: number | null;
    sourceDataset: string | null;
  }>;
  requestedLatitude: number;
  requestedLongitude: number;
  sampleKey: string;
  status: ElevationSampleStatus;
  verticalDatum: ElevationVerticalDatum;
}>;

export type NormalizedElevationResult = Readonly<{
  samples: readonly NormalizedElevationSample[];
}>;

export interface ElevationProvider {
  readonly capabilities: ElevationProviderCapabilities;
  readonly name: ElevationProviderName;
  getElevations(request: ElevationProviderRequest): Promise<NormalizedElevationResult>;
}

export function freezeElevationResult(
  samples: readonly NormalizedElevationSample[],
): NormalizedElevationResult {
  return Object.freeze({
    samples: Object.freeze(
      samples.map((sample) =>
        Object.freeze({
          ...sample,
          providerCoordinate:
            sample.providerCoordinate === null
              ? null
              : Object.freeze({ ...sample.providerCoordinate }),
          quality: Object.freeze({ ...sample.quality }),
        }),
      ),
    ),
  });
}
