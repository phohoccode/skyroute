import { SAFETY_FINDING_CODES } from '@api/modules/analyses/finding-code.catalog';

import type { TerrainElevationCollection } from './terrain-elevation-collection.service';
import { terrainLocationKey } from './terrain-elevation-collection.service';

export const TERRAIN_CLEARANCE_CALCULATION_VERSION = 'terrain-clearance-mvp-v1';

export type TerrainEvaluationInput = Readonly<{
  collection: TerrainElevationCollection;
  config: Readonly<{
    maxHorizontalResolutionMeters: number;
    minimumClearanceMeters: number;
    minimumCoverageRatio: number;
    terrainElevationChangeWarningMeters: number;
  }>;
  segments: readonly Readonly<{
    from: Readonly<{ altitudeMeters: number }>;
    to: Readonly<{ altitudeMeters: number }>;
  }>[];
}>;

export type TerrainEvaluatedSample = Readonly<{
  clearanceMeters: number | null;
  elevationMeters: number | null;
  plannedAltitudeMeters: number | null;
  sample: TerrainElevationCollection['samples'][number];
  source: Readonly<{
    fetchedAt: string;
    horizontalResolutionMeters: number | null;
    provider: string;
    providerVersion: string;
    sourceDataset: string | null;
    status: 'FAILED' | 'NO_DATA' | 'SUCCESS' | 'UNSUPPORTED';
    verticalDatum: string;
  }>;
}>;

export type TerrainEvaluationFinding = Readonly<{
  code:
    | typeof SAFETY_FINDING_CODES.TERRAIN_CLEARANCE_LOW
    | typeof SAFETY_FINDING_CODES.TERRAIN_COVERAGE_LOW
    | typeof SAFETY_FINDING_CODES.TERRAIN_DATA_LOW_RESOLUTION
    | typeof SAFETY_FINDING_CODES.TERRAIN_DATA_UNAVAILABLE
    | typeof SAFETY_FINDING_CODES.TERRAIN_ELEVATION_CHANGE_LARGE
    | typeof SAFETY_FINDING_CODES.TERRAIN_ROUTE_BELOW_SURFACE_ESTIMATE;
  measuredValue: number | null;
  recommendation: string;
  sample: TerrainEvaluatedSample | null;
  severity: 'CRITICAL' | 'WARNING';
  threshold: number | null;
}>;

export type TerrainEvaluationResult = Readonly<{
  findings: readonly TerrainEvaluationFinding[];
  samples: readonly TerrainEvaluatedSample[];
  summary: Readonly<{
    coverageRatio: number;
    coveredDistanceMeters: number;
    homeAvailable: boolean;
    longestMissingGapMeters: number;
    maximumElevationDeltaMeters: number | null;
    maximumTerrainElevationMeters: number | null;
    minimumClearanceMeters: number | null;
    missingDistanceMeters: number;
    requestedSampleCount: number;
    successfulSampleCount: number;
    status: 'FAILED' | 'PARTIAL' | 'SUCCEEDED';
  }>;
}>;

function finite(value: number | null): value is number {
  return value !== null && Number.isFinite(value);
}

function totalAndGaps(samples: readonly TerrainEvaluatedSample[]): Readonly<{
  coveredDistanceMeters: number;
  longestMissingGapMeters: number;
  missingDistanceMeters: number;
}> {
  const total = samples.at(-1)?.sample.cumulativeDistanceMeters ?? 0;
  if (total === 0)
    return { coveredDistanceMeters: 0, longestMissingGapMeters: 0, missingDistanceMeters: 0 };
  let missingDistanceMeters = 0;
  let longestMissingGapMeters = 0;
  let gapStart: number | null = null;
  samples.forEach((entry, index) => {
    const missing = entry.source.status !== 'SUCCESS' || entry.elevationMeters === null;
    if (missing && gapStart === null)
      gapStart = samples[index - 1]?.sample.cumulativeDistanceMeters ?? 0;
    if (!missing && gapStart !== null) {
      const end = entry.sample.cumulativeDistanceMeters;
      const length = Math.max(0, end - gapStart);
      missingDistanceMeters += length;
      longestMissingGapMeters = Math.max(longestMissingGapMeters, length);
      gapStart = null;
    }
  });
  if (gapStart !== null) {
    const length = Math.max(0, total - gapStart);
    missingDistanceMeters += length;
    longestMissingGapMeters = Math.max(longestMissingGapMeters, length);
  }
  return {
    coveredDistanceMeters: Math.max(0, total - missingDistanceMeters),
    longestMissingGapMeters,
    missingDistanceMeters,
  };
}

/**
 * The current waypoint contract stores altitude relative to Home. A planned MSL-like altitude is
 * therefore estimated only when Home and route samples share one non-unknown provider datum.
 */
export function evaluateTerrain(input: TerrainEvaluationInput): TerrainEvaluationResult {
  const homeOccurrence = input.collection.samples.find(
    (sample) => sample.occurrenceType === 'HOME',
  );
  const home =
    homeOccurrence === undefined
      ? undefined
      : input.collection.elevations.get(
          terrainLocationKey(homeOccurrence.latitude, homeOccurrence.longitude),
        );
  const canReferenceHome =
    home?.status === 'SUCCESS' && finite(home.elevationMeters) && home.verticalDatum !== 'UNKNOWN';
  const samples: TerrainEvaluatedSample[] = input.collection.samples.map((sample) => {
    const elevation = input.collection.elevations.get(
      terrainLocationKey(sample.latitude, sample.longitude),
    );
    if (elevation === undefined)
      throw new Error('Terrain collection did not return an occurrence location.');
    const segment = input.segments[sample.segmentIndex];
    if (segment === undefined) throw new Error('Terrain sample references an unknown segment.');
    const relativeAltitude =
      segment.from.altitudeMeters +
      (segment.to.altitudeMeters - segment.from.altitudeMeters) * sample.interpolationFraction;
    const datumCompatible = canReferenceHome && elevation.verticalDatum === home.verticalDatum;
    const plannedAltitudeMeters = datumCompatible ? home.elevationMeters + relativeAltitude : null;
    const clearanceMeters =
      plannedAltitudeMeters !== null &&
      elevation.status === 'SUCCESS' &&
      finite(elevation.elevationMeters)
        ? plannedAltitudeMeters - elevation.elevationMeters
        : null;
    return {
      clearanceMeters,
      elevationMeters: elevation.elevationMeters,
      plannedAltitudeMeters,
      sample,
      source: {
        fetchedAt: elevation.fetchedAt,
        horizontalResolutionMeters: elevation.quality.horizontalResolutionMeters,
        provider: elevation.provider,
        providerVersion: elevation.providerVersion,
        sourceDataset: elevation.quality.sourceDataset,
        status: elevation.status,
        verticalDatum: elevation.verticalDatum,
      },
    };
  });
  const successful = samples.filter(
    (sample) => sample.source.status === 'SUCCESS' && finite(sample.elevationMeters),
  );
  const gaps = totalAndGaps(samples);
  const coverageRatio = samples.length === 0 ? 0 : successful.length / samples.length;
  const elevations = successful.map((sample) => sample.elevationMeters).filter(finite);
  const clearances = samples.map((sample) => sample.clearanceMeters).filter(finite);
  const terrainDeltas = samples.slice(1).flatMap((sample, index) => {
    const previous = samples[index];
    if (
      previous === undefined ||
      previous.sample.segmentIndex !== sample.sample.segmentIndex ||
      !finite(previous.elevationMeters) ||
      !finite(sample.elevationMeters)
    )
      return [];
    return [{ delta: Math.abs(sample.elevationMeters - previous.elevationMeters), sample }];
  });
  const findings: TerrainEvaluationFinding[] = [];
  for (const sample of samples) {
    if (sample.clearanceMeters === null) continue;
    if (sample.clearanceMeters < 0) {
      findings.push({
        code: SAFETY_FINDING_CODES.TERRAIN_ROUTE_BELOW_SURFACE_ESTIMATE,
        measuredValue: sample.clearanceMeters,
        recommendation: 'Review the route altitude and terrain data before flight.',
        sample,
        severity: 'CRITICAL',
        threshold: 0,
      });
    } else if (sample.clearanceMeters < input.config.minimumClearanceMeters) {
      findings.push({
        code: SAFETY_FINDING_CODES.TERRAIN_CLEARANCE_LOW,
        measuredValue: sample.clearanceMeters,
        recommendation: 'Review the route altitude and terrain profile before flight.',
        sample,
        severity: 'WARNING',
        threshold: input.config.minimumClearanceMeters,
      });
    }
  }
  for (const change of terrainDeltas) {
    if (change.delta >= input.config.terrainElevationChangeWarningMeters) {
      findings.push({
        code: SAFETY_FINDING_CODES.TERRAIN_ELEVATION_CHANGE_LARGE,
        measuredValue: change.delta,
        recommendation: 'Review this terrain change and planned route altitude before flight.',
        sample: change.sample,
        severity: 'WARNING',
        threshold: input.config.terrainElevationChangeWarningMeters,
      });
    }
  }
  const resolution = samples.find((sample) => sample.source.horizontalResolutionMeters !== null)
    ?.source.horizontalResolutionMeters;
  if (
    resolution !== null &&
    resolution !== undefined &&
    resolution > input.config.maxHorizontalResolutionMeters
  ) {
    findings.push({
      code: SAFETY_FINDING_CODES.TERRAIN_DATA_LOW_RESOLUTION,
      measuredValue: resolution,
      recommendation:
        'Use terrain data with suitable local resolution before relying on this estimate.',
      sample: null,
      severity: 'WARNING',
      threshold: input.config.maxHorizontalResolutionMeters,
    });
  }
  if (!canReferenceHome || coverageRatio < input.config.minimumCoverageRatio) {
    findings.push({
      code: SAFETY_FINDING_CODES.TERRAIN_COVERAGE_LOW,
      measuredValue: coverageRatio,
      recommendation: 'Review missing terrain data and verify the route before flight.',
      sample: null,
      severity: 'WARNING',
      threshold: input.config.minimumCoverageRatio,
    });
  }
  if (successful.length === 0) {
    findings.push({
      code: SAFETY_FINDING_CODES.TERRAIN_DATA_UNAVAILABLE,
      measuredValue: null,
      recommendation:
        'Run a new analysis when terrain data is available and verify local conditions.',
      sample: null,
      severity: 'WARNING',
      threshold: null,
    });
  }
  return {
    findings: Object.freeze(findings),
    samples: Object.freeze(samples),
    summary: {
      coverageRatio,
      coveredDistanceMeters: gaps.coveredDistanceMeters,
      homeAvailable: canReferenceHome,
      longestMissingGapMeters: gaps.longestMissingGapMeters,
      maximumElevationDeltaMeters:
        terrainDeltas.length === 0 ? null : Math.max(...terrainDeltas.map((item) => item.delta)),
      maximumTerrainElevationMeters: elevations.length === 0 ? null : Math.max(...elevations),
      minimumClearanceMeters: clearances.length === 0 ? null : Math.min(...clearances),
      missingDistanceMeters: gaps.missingDistanceMeters,
      requestedSampleCount: samples.length,
      successfulSampleCount: successful.length,
      status:
        successful.length === 0
          ? 'FAILED'
          : successful.length === samples.length
            ? 'SUCCEEDED'
            : 'PARTIAL',
    },
  };
}
