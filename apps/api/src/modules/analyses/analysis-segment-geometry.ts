import type { AnalysisSegment } from './entities/analysis-segment.entity';

export type AnalysisSegmentLocation = Readonly<{
  latitude: number;
  longitude: number;
}>;

function coordinate(value: string, minimum: number, maximum: number): number {
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < minimum || parsed > maximum) {
    throw new RangeError('Analysis segment geometry contains an invalid coordinate.');
  }

  return parsed;
}

export function getAnalysisSegmentEndpoints(segment: AnalysisSegment): Readonly<{
  from: AnalysisSegmentLocation;
  to: AnalysisSegmentLocation;
}> {
  return {
    from: {
      latitude: coordinate(segment.fromLatitude, -90, 90),
      longitude: coordinate(segment.fromLongitude, -180, 180),
    },
    to: {
      latitude: coordinate(segment.toLatitude, -90, 90),
      longitude: coordinate(segment.toLongitude, -180, 180),
    },
  };
}

export function toAnalysisSegmentLineStringWkt(segment: AnalysisSegment): string {
  const { from, to } = getAnalysisSegmentEndpoints(segment);

  if (from.latitude === to.latitude && from.longitude === to.longitude) {
    throw new RangeError('Analysis segment geometry cannot have identical endpoints.');
  }

  return `LINESTRING(${from.longitude} ${from.latitude}, ${to.longitude} ${to.latitude})`;
}

export function getAnalysisSegmentMidpoint(segment: AnalysisSegment): AnalysisSegmentLocation {
  const { from, to } = getAnalysisSegmentEndpoints(segment);

  return {
    latitude: (from.latitude + to.latitude) / 2,
    longitude: (from.longitude + to.longitude) / 2,
  };
}
