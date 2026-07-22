import { describe, expect, it } from 'vitest';

import { AnalysisSegment } from '@api/modules/analyses/entities/analysis-segment.entity';
import { toRestrictedZoneCandidateEnvelopeWkt } from '@api/modules/restricted-zones/restricted-zone-spatial-query.service';

function segment(
  fromLongitude: string,
  fromLatitude: string,
  toLongitude: string,
  toLatitude: string,
): AnalysisSegment {
  return Object.assign(new AnalysisSegment(), {
    fromLatitude,
    fromLongitude,
    toLatitude,
    toLongitude,
  });
}

describe('restricted zone spatial candidate envelope', () => {
  it('expands the segment bounds for the proximity threshold', () => {
    const wkt = toRestrictedZoneCandidateEnvelopeWkt(
      segment('106.7', '10.7', '106.8', '10.8'),
      1_000,
    );
    const coordinates = [...wkt.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map(
      (match) => [Number(match[1]), Number(match[2])] as const,
    );

    expect(wkt).toMatch(/^POLYGON\(\(/);
    expect(Math.min(...coordinates.map(([longitude]) => longitude))).toBeLessThan(106.7);
    expect(Math.max(...coordinates.map(([longitude]) => longitude))).toBeGreaterThan(106.8);
    expect(Math.min(...coordinates.map(([, latitude]) => latitude))).toBeLessThan(10.7);
    expect(Math.max(...coordinates.map(([, latitude]) => latitude))).toBeGreaterThan(10.8);
    expect(coordinates.at(-1)).toEqual(coordinates[0]);
  });

  it('uses a whole-world longitude envelope when expansion crosses the antimeridian', () => {
    const wkt = toRestrictedZoneCandidateEnvelopeWkt(
      segment('179.999', '0', '-179.999', '0.01'),
      2_000,
    );

    expect(wkt).toContain('-180');
    expect(wkt).toContain('180');
  });
});
