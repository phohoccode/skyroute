import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export const terrainConfig = registerAs('terrain', () => {
  const environment = parseApplicationEnvironment(process.env);

  return {
    apiBaseUrl: environment.ELEVATION_API_BASE_URL,
    maxSamplePoints: environment.TERRAIN_MAX_SAMPLE_POINTS,
    maxHorizontalResolutionMeters: environment.TERRAIN_MAX_HORIZONTAL_RESOLUTION_METERS,
    minimumClearanceMeters: environment.TERRAIN_MIN_CLEARANCE_METERS,
    minimumCoverageRatio: environment.TERRAIN_MIN_COVERAGE_RATIO,
    provider: environment.ELEVATION_PROVIDER,
    requestTimeoutMs: environment.ELEVATION_REQUEST_TIMEOUT_MS,
    sampleIntervalMeters: environment.TERRAIN_SAMPLE_INTERVAL_METERS,
    terrainElevationChangeWarningMeters: environment.TERRAIN_ELEVATION_CHANGE_WARNING_METERS,
  } as const;
});
