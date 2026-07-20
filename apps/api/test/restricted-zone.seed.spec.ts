import { describe, expect, it } from 'vitest';

import {
  RestrictedZoneSeverity,
  RestrictedZoneStatus,
  RestrictedZoneType,
} from '@api/modules/restricted-zones/entities/restricted-zone.enums';
import { restrictedZoneSeeds } from '@api/modules/restricted-zones/restricted-zone.seed';

describe('restricted zone demo seeds', () => {
  it('contains fictional source-labelled prohibited, warning, expired, future and multipolygon fixtures', () => {
    const sourceIds = restrictedZoneSeeds.map((seed) => seed.sourceZoneId);

    expect(restrictedZoneSeeds).toHaveLength(5);
    expect(restrictedZoneSeeds.every((seed) => seed.sourceName === 'SkyRoute Demo')).toBe(true);
    expect(
      restrictedZoneSeeds.every((seed) => seed.sourceReference?.startsWith('DEMO_DATA:')),
    ).toBe(true);
    expect(
      restrictedZoneSeeds.some((seed) => seed.zoneType === RestrictedZoneType.PROHIBITED),
    ).toBe(true);
    expect(restrictedZoneSeeds.some((seed) => seed.zoneType === RestrictedZoneType.WARNING)).toBe(
      true,
    );
    expect(
      restrictedZoneSeeds.some((seed) => seed.severity === RestrictedZoneSeverity.CRITICAL),
    ).toBe(true);
    expect(restrictedZoneSeeds.every((seed) => seed.status === RestrictedZoneStatus.ACTIVE)).toBe(
      true,
    );
    expect(sourceIds).toContain('demo-expired-zone-c');
    expect(sourceIds).toContain('demo-future-zone-d');
    expect(sourceIds).toContain('demo-multipolygon-zone-e');
  });
});
