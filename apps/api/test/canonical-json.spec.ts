import { describe, expect, it } from 'vitest';

import { canonicalJson, sha256CanonicalJson } from '@api/modules/analyses/canonical-json';

describe('analysis canonical JSON', () => {
  it('keeps semantic object data stable across key order and numeric zero representations', () => {
    const first = {
      analysisConfig: { ruleVersion: 'mvp-unassigned', version: 'mvp-v1' },
      route: { altitudeMeters: 100, latitude: -0, longitude: 106.660172 },
    };
    const second = {
      route: { longitude: 106.660172, latitude: 0, altitudeMeters: 100.0 },
      analysisConfig: { version: 'mvp-v1', ruleVersion: 'mvp-unassigned' },
    };

    expect(canonicalJson(first)).toBe(canonicalJson(second));
    expect(sha256CanonicalJson(first)).toBe(sha256CanonicalJson(second));
    expect(sha256CanonicalJson(first)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('preserves meaningful ordered arrays and ignores undefined object properties', () => {
    const baseline = {
      route: {
        waypoints: [
          { latitude: 10.762622, order: 0 },
          { latitude: 10.772622, order: 1 },
        ],
      },
    };
    const withPresentationFields = {
      route: {
        waypoints: [
          { order: 0, latitude: 10.762622 },
          { order: 1, latitude: 10.772622 },
        ],
      },
      transient: undefined,
    };
    const reordered = {
      route: {
        waypoints: [
          { order: 1, latitude: 10.772622 },
          { order: 0, latitude: 10.762622 },
        ],
      },
    };

    expect(sha256CanonicalJson(baseline)).toBe(sha256CanonicalJson(withPresentationFields));
    expect(sha256CanonicalJson(baseline)).not.toBe(sha256CanonicalJson(reordered));
  });

  it('rejects non-finite data instead of producing an ambiguous hash', () => {
    expect(() => canonicalJson({ value: Number.NaN })).toThrow(
      'Canonical JSON does not support non-finite numbers',
    );
  });
});
