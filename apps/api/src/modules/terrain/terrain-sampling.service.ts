import { Injectable } from '@nestjs/common';

import { sha256CanonicalJson } from '@api/modules/analyses/canonical-json';
import type { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';

import { ElevationProviderError } from './elevation-provider.error';

export const TERRAIN_SAMPLING_VERSION = 'terrain-sampling-mvp-v1';
const zeroLengthMeters = 0.000001;

type Coordinate = Readonly<{ latitude: number; longitude: number }>;

export type TerrainSampleOccurrence = Readonly<{
  cumulativeDistanceMeters: number;
  distanceAlongSegmentMeters: number;
  effectiveIntervalMeters: number;
  interpolationFraction: number;
  latitude: number;
  longitude: number;
  occurrenceType: 'HOME' | 'RETURN_HOME' | 'SEGMENT_INTERMEDIATE' | 'WAYPOINT_BOUNDARY';
  requestedIntervalMeters: number;
  routeOrder: number | null;
  sampleKey: string;
  segmentIndex: number;
  segmentType: 'OUTBOUND' | 'RETURN_HOME';
  strategyVersion: typeof TERRAIN_SAMPLING_VERSION;
}>;

export type TerrainSamplingResult = Readonly<{
  effectiveIntervalMeters: number;
  requestedIntervalMeters: number;
  samples: readonly TerrainSampleOccurrence[];
  strategyVersion: typeof TERRAIN_SAMPLING_VERSION;
}>;

function radians(value: number): number {
  return (value * Math.PI) / 180;
}

function degrees(value: number): number {
  return (value * 180) / Math.PI;
}

function normalizedLongitude(value: number): number {
  const normalized = ((value + 540) % 360) - 180;
  return normalized === -180 ? 180 : normalized;
}

/** Great-circle interpolation preserves antimeridian behaviour for terrain sample locations. */
export function interpolateGeodesic(
  from: Coordinate,
  to: Coordinate,
  fraction: number,
): Coordinate {
  if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) {
    throw new RangeError('Terrain interpolation fraction is invalid.');
  }
  if (fraction === 0) return Object.freeze({ ...from });
  if (fraction === 1) return Object.freeze({ ...to });
  const fromLatitude = radians(from.latitude);
  const fromLongitude = radians(from.longitude);
  const toLatitude = radians(to.latitude);
  const toLongitude = radians(to.longitude);
  const fromVector = [
    Math.cos(fromLatitude) * Math.cos(fromLongitude),
    Math.cos(fromLatitude) * Math.sin(fromLongitude),
    Math.sin(fromLatitude),
  ] as const;
  const toVector = [
    Math.cos(toLatitude) * Math.cos(toLongitude),
    Math.cos(toLatitude) * Math.sin(toLongitude),
    Math.sin(toLatitude),
  ] as const;
  const dot = Math.min(
    1,
    Math.max(
      -1,
      fromVector[0] * toVector[0] + fromVector[1] * toVector[1] + fromVector[2] * toVector[2],
    ),
  );
  const angle = Math.acos(dot);
  if (angle < 1e-12) return Object.freeze({ ...from });
  const sine = Math.sin(angle);
  const fromWeight = Math.sin((1 - fraction) * angle) / sine;
  const toWeight = Math.sin(fraction * angle) / sine;
  const x = fromWeight * fromVector[0] + toWeight * toVector[0];
  const y = fromWeight * fromVector[1] + toWeight * toVector[1];
  const z = fromWeight * fromVector[2] + toWeight * toVector[2];
  return Object.freeze({
    latitude: degrees(Math.atan2(z, Math.hypot(x, y))),
    longitude: normalizedLongitude(degrees(Math.atan2(y, x))),
  });
}

function sampleCount(distances: readonly number[], intervalMeters: number): number {
  return (
    1 +
    distances.reduce(
      (count, distance) =>
        count + (distance > zeroLengthMeters ? Math.ceil(distance / intervalMeters) : 0),
      0,
    )
  );
}

function effectiveInterval(
  distances: readonly number[],
  requestedIntervalMeters: number,
  maximumSamples: number,
): number {
  if (sampleCount(distances, requestedIntervalMeters) <= maximumSamples)
    return requestedIntervalMeters;
  const nonZeroSegments = distances.filter((distance) => distance > zeroLengthMeters).length;
  if (nonZeroSegments + 1 > maximumSamples) {
    throw new ElevationProviderError('ELEVATION_SAMPLE_LIMIT_EXCEEDED', { provider: 'OPEN_METEO' });
  }
  let lower = requestedIntervalMeters;
  let upper = Math.max(
    requestedIntervalMeters,
    distances.reduce((sum, distance) => sum + distance, 0),
  );
  for (let iteration = 0; iteration < 60; iteration += 1) {
    const midpoint = (lower + upper) / 2;
    if (sampleCount(distances, midpoint) <= maximumSamples) upper = midpoint;
    else lower = midpoint;
  }
  return upper;
}

@Injectable()
export class TerrainSamplingService {
  public select(
    analysis: Pick<FlightAnalysis, 'id' | 'inputSnapshot'>,
    requestedIntervalMeters: number,
    maximumSamples: number,
  ): TerrainSamplingResult {
    if (
      !Number.isFinite(requestedIntervalMeters) ||
      requestedIntervalMeters <= 0 ||
      !Number.isInteger(maximumSamples) ||
      maximumSamples < 2
    ) {
      throw new ElevationProviderError('ELEVATION_PROVIDER_REQUEST_INVALID', {
        provider: 'OPEN_METEO',
      });
    }
    const segments = analysis.inputSnapshot.calculation.segments;
    if (segments.length === 0) {
      throw new ElevationProviderError('ELEVATION_DATA_UNAVAILABLE', { provider: 'OPEN_METEO' });
    }
    const distances = segments.map((segment) => segment.distanceMeters);
    if (distances.some((distance) => !Number.isFinite(distance) || distance < 0)) {
      throw new ElevationProviderError('ELEVATION_DATA_UNAVAILABLE', { provider: 'OPEN_METEO' });
    }
    const interval = effectiveInterval(distances, requestedIntervalMeters, maximumSamples);
    const samples: TerrainSampleOccurrence[] = [];
    const first = segments[0];
    if (first === undefined)
      throw new ElevationProviderError('ELEVATION_DATA_UNAVAILABLE', { provider: 'OPEN_METEO' });
    const firstDistance = distances[0];
    if (firstDistance === undefined) {
      throw new ElevationProviderError('ELEVATION_DATA_UNAVAILABLE', { provider: 'OPEN_METEO' });
    }
    samples.push(
      this.toSample(
        analysis,
        first,
        firstDistance,
        0,
        0,
        interval,
        requestedIntervalMeters,
        'HOME',
      ),
    );
    for (const [index, segment] of segments.entries()) {
      const distance = distances[index];
      if (distance === undefined || distance <= zeroLengthMeters) continue;
      const steps = Math.ceil(distance / interval);
      for (let step = index === 0 ? 1 : 1; step <= steps; step += 1) {
        const fraction = step / steps;
        const occurrenceType =
          step < steps
            ? 'SEGMENT_INTERMEDIATE'
            : segment.type === 'RETURN_HOME'
              ? 'RETURN_HOME'
              : 'WAYPOINT_BOUNDARY';
        samples.push(
          this.toSample(
            analysis,
            segment,
            distance,
            distance * fraction,
            fraction,
            interval,
            requestedIntervalMeters,
            occurrenceType,
          ),
        );
      }
    }
    if (samples.length > maximumSamples) {
      throw new ElevationProviderError('ELEVATION_SAMPLE_LIMIT_EXCEEDED', {
        provider: 'OPEN_METEO',
      });
    }
    return Object.freeze({
      effectiveIntervalMeters: interval,
      requestedIntervalMeters,
      samples: Object.freeze(samples),
      strategyVersion: TERRAIN_SAMPLING_VERSION,
    });
  }

  private toSample(
    analysis: Pick<FlightAnalysis, 'id' | 'inputSnapshot'>,
    segment: FlightAnalysis['inputSnapshot']['calculation']['segments'][number],
    segmentDistanceMeters: number,
    distanceAlongSegmentMeters: number,
    fraction: number,
    effectiveIntervalMeters: number,
    requestedIntervalMeters: number,
    occurrenceType: TerrainSampleOccurrence['occurrenceType'],
  ): TerrainSampleOccurrence {
    const point = interpolateGeodesic(segment.from, segment.to, fraction);
    const segmentStartDistance = segment.cumulativeDistanceMeters - segmentDistanceMeters;
    const routeOrder =
      occurrenceType === 'HOME' ? segment.from.order : fraction === 1 ? segment.to.order : null;
    const identity = {
      analysisId: analysis.id,
      distanceAlongSegmentMeters: Number(distanceAlongSegmentMeters.toFixed(6)),
      routeVersion: analysis.inputSnapshot.route.routeVersion,
      segmentIndex: segment.index,
      segmentType: segment.type,
      strategyVersion: TERRAIN_SAMPLING_VERSION,
    };
    return Object.freeze({
      cumulativeDistanceMeters: segmentStartDistance + distanceAlongSegmentMeters,
      distanceAlongSegmentMeters,
      effectiveIntervalMeters,
      interpolationFraction: fraction,
      latitude: point.latitude,
      longitude: point.longitude,
      occurrenceType,
      requestedIntervalMeters,
      routeOrder,
      sampleKey: sha256CanonicalJson(identity),
      segmentIndex: segment.index,
      segmentType: segment.type,
      strategyVersion: TERRAIN_SAMPLING_VERSION,
    });
  }
}
