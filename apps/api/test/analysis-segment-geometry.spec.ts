import { describe, expect, it } from 'vitest';

import {
  getAnalysisSegmentMidpoint,
  toAnalysisSegmentLineStringWkt,
} from '@api/modules/analyses/analysis-segment-geometry';
import type { AnalysisSegment } from '@api/modules/analyses/entities/analysis-segment.entity';

function segment(
  fromLatitude: string,
  fromLongitude: string,
  toLatitude: string,
  toLongitude: string,
): AnalysisSegment {
  return {
    fromLatitude,
    fromLongitude,
    toLatitude,
    toLongitude,
  } as AnalysisSegment;
}

describe('analysis segment geometry', () => {
  it('builds a SRID-ready LINESTRING with explicit longitude-latitude order', () => {
    expect(
      toAnalysisSegmentLineStringWkt(segment('10.7635', '106.6595', '10.7645', '106.6625')),
    ).toBe('LINESTRING(106.6595 10.7635, 106.6625 10.7645)');
  });

  it('uses the stored segment endpoints to derive a deterministic midpoint', () => {
    expect(getAnalysisSegmentMidpoint(segment('10', '106', '12', '110'))).toEqual({
      latitude: 11,
      longitude: 108,
    });
  });

  it('rejects malformed or degenerate immutable segment geometry', () => {
    expect(() => toAnalysisSegmentLineStringWkt(segment('91', '106', '12', '110'))).toThrow(
      'invalid coordinate',
    );
    expect(() => toAnalysisSegmentLineStringWkt(segment('10', '106', '10', '106'))).toThrow(
      'identical endpoints',
    );
  });
});
