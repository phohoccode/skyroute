import { describe, expect, it } from 'vitest';

import {
  getRestrictedZoneGeoJson,
  getSelectedSegmentGeoJson,
} from '@web/features/flight-plans/components/restricted-zone-map';
import type { RestrictedZoneAnalysisZone } from '@web/features/flight-plans/api/analysis-api';

const zone: RestrictedZoneAnalysisZone = {
  affectedSegmentIndexes: [1],
  dataQuality: 'DEMO',
  description: null,
  findings: [
    {
      code: 'RESTRICTED_ZONE_PROXIMITY_WARNING',
      distanceMeters: 100,
      isBlocker: false,
      key: 'finding',
      location: null,
      recommendation: 'Increase clearance.',
      relationship: 'PROXIMITY',
      segment: {
        fromWaypointOrder: 2,
        fromWaypointType: 'WAYPOINT',
        index: 2,
        isReturnHome: true,
        toWaypointOrder: 0,
        toWaypointType: 'HOME',
      },
      severity: 'WARNING',
    },
  ],
  freshness: {
    fetchedAt: '2030-01-01T00:00:00.000Z',
    importedAt: '2030-01-01T00:00:00.000Z',
    sourceIssuedAt: null,
  },
  geometry: {
    coordinates: [
      [
        [
          [106, 10],
          [107, 10],
          [107, 11],
          [106, 10],
        ],
      ],
    ],
    type: 'MultiPolygon',
  },
  id: 'demo-zone',
  name: 'Demo zone',
  severity: 'WARNING',
  source: { name: 'SkyRoute Demo', reference: 'DEMO_DATA:m6', version: 1, zoneId: 'zone' },
  type: 'PROHIBITED',
  validity: { from: '2029-01-01T00:00:00.000Z', until: null },
};

describe('restricted-zone map data', () => {
  it('keeps multipolygon geometry and a safe label in a stable feature source', () => {
    const source = getRestrictedZoneGeoJson([zone]);

    expect(source.features[0]).toMatchObject({
      properties: { label: 'Prohibited: Demo zone', type: 'PROHIBITED', zoneId: 'demo-zone' },
      type: 'Feature',
    });
    expect(source.features[0]?.geometry.coordinates[0]?.[0]).toHaveLength(4);
  });

  it('highlights the stored Return to Home context without inventing a proximity buffer', () => {
    const segment = getSelectedSegmentGeoJson(
      [
        { clientId: 'home', latitude: 10, longitude: 106, type: 'HOME' },
        { clientId: 'waypoint', latitude: 10.5, longitude: 106.5, type: 'WAYPOINT' },
      ],
      zone.findings[0],
    );

    expect(segment.geometry.coordinates).toEqual([
      [106.5, 10.5],
      [106, 10],
    ]);
  });
});
