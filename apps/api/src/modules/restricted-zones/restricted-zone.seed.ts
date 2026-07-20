import {
  RestrictedZoneSeverity,
  RestrictedZoneStatus,
  RestrictedZoneType,
} from './entities/restricted-zone.enums';
import type {
  RestrictedZoneImportSummary,
  RestrictedZoneImportRecord,
  RestrictedZoneImportService,
} from './restricted-zone-import.service';

const demoSource = 'SkyRoute Demo';
const demoVersion = 1;
const demoFetchedAt = new Date('2026-01-01T00:00:00.000Z');

// These are deliberately fictional fixtures, not aviation or legal airspace data.
export const restrictedZoneSeeds: readonly RestrictedZoneImportRecord[] = [
  {
    sourceName: demoSource,
    sourceZoneId: 'demo-prohibited-zone-a',
    sourceVersion: demoVersion,
    name: 'SkyRoute Demo Prohibited Zone A',
    description: 'Fictional demo-only prohibited polygon for spatial verification.',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [106.6601, 10.7625],
          [106.6621, 10.7625],
          [106.6621, 10.7645],
          [106.6601, 10.7645],
          [106.6601, 10.7625],
        ],
      ],
    },
    zoneType: RestrictedZoneType.PROHIBITED,
    severity: RestrictedZoneSeverity.CRITICAL,
    status: RestrictedZoneStatus.ACTIVE,
    validFrom: new Date('2020-01-01T00:00:00.000Z'),
    validUntil: null,
    sourceReference: 'DEMO_DATA:demo-prohibited-zone-a',
    sourceLicense: 'SkyRoute demo fixture only',
    sourceIssuedAt: demoFetchedAt,
    fetchedAt: demoFetchedAt,
  },
  {
    sourceName: demoSource,
    sourceZoneId: 'demo-warning-zone-b',
    sourceVersion: demoVersion,
    name: 'SkyRoute Demo Warning Zone B',
    description: 'Fictional demo-only warning polygon with a hole.',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [106.665, 10.766],
          [106.669, 10.766],
          [106.669, 10.77],
          [106.665, 10.77],
          [106.665, 10.766],
        ],
        [
          [106.666, 10.767],
          [106.668, 10.767],
          [106.668, 10.769],
          [106.666, 10.769],
          [106.666, 10.767],
        ],
      ],
    },
    zoneType: RestrictedZoneType.WARNING,
    severity: RestrictedZoneSeverity.WARNING,
    status: RestrictedZoneStatus.ACTIVE,
    validFrom: new Date('2020-01-01T00:00:00.000Z'),
    validUntil: null,
    sourceReference: 'DEMO_DATA:demo-warning-zone-b',
    sourceLicense: 'SkyRoute demo fixture only',
    sourceIssuedAt: demoFetchedAt,
    fetchedAt: demoFetchedAt,
  },
  {
    sourceName: demoSource,
    sourceZoneId: 'demo-expired-zone-c',
    sourceVersion: demoVersion,
    name: 'SkyRoute Demo Expired Zone C',
    description: 'Fictional expired fixture for validity-boundary tests.',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [106.671, 10.762],
          [106.673, 10.762],
          [106.673, 10.764],
          [106.671, 10.764],
          [106.671, 10.762],
        ],
      ],
    },
    zoneType: RestrictedZoneType.WARNING,
    severity: RestrictedZoneSeverity.INFO,
    status: RestrictedZoneStatus.ACTIVE,
    validFrom: new Date('2020-01-01T00:00:00.000Z'),
    validUntil: new Date('2021-01-01T00:00:00.000Z'),
    sourceReference: 'DEMO_DATA:demo-expired-zone-c',
    sourceLicense: 'SkyRoute demo fixture only',
    sourceIssuedAt: demoFetchedAt,
    fetchedAt: demoFetchedAt,
  },
  {
    sourceName: demoSource,
    sourceZoneId: 'demo-future-zone-d',
    sourceVersion: demoVersion,
    name: 'SkyRoute Demo Future Zone D',
    description: 'Fictional future fixture for validity-boundary tests.',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [106.675, 10.762],
          [106.677, 10.762],
          [106.677, 10.764],
          [106.675, 10.764],
          [106.675, 10.762],
        ],
      ],
    },
    zoneType: RestrictedZoneType.PROHIBITED,
    severity: RestrictedZoneSeverity.CRITICAL,
    status: RestrictedZoneStatus.ACTIVE,
    validFrom: new Date('2099-01-01T00:00:00.000Z'),
    validUntil: null,
    sourceReference: 'DEMO_DATA:demo-future-zone-d',
    sourceLicense: 'SkyRoute demo fixture only',
    sourceIssuedAt: demoFetchedAt,
    fetchedAt: demoFetchedAt,
  },
  {
    sourceName: demoSource,
    sourceZoneId: 'demo-multipolygon-zone-e',
    sourceVersion: demoVersion,
    name: 'SkyRoute Demo MultiPolygon Zone E',
    description: 'Fictional active MultiPolygon fixture with two separate polygons.',
    geometry: {
      type: 'MultiPolygon',
      coordinates: [
        [
          [
            [106.68, 10.766],
            [106.681, 10.766],
            [106.681, 10.767],
            [106.68, 10.767],
            [106.68, 10.766],
          ],
        ],
        [
          [
            [106.683, 10.768],
            [106.684, 10.768],
            [106.684, 10.769],
            [106.683, 10.769],
            [106.683, 10.768],
          ],
        ],
      ],
    },
    zoneType: RestrictedZoneType.WARNING,
    severity: RestrictedZoneSeverity.WARNING,
    status: RestrictedZoneStatus.ACTIVE,
    validFrom: new Date('2020-01-01T00:00:00.000Z'),
    validUntil: null,
    sourceReference: 'DEMO_DATA:demo-multipolygon-zone-e',
    sourceLicense: 'SkyRoute demo fixture only',
    sourceIssuedAt: demoFetchedAt,
    fetchedAt: demoFetchedAt,
  },
];

export function seedRestrictedZones(
  importer: RestrictedZoneImportService,
): Promise<RestrictedZoneImportSummary> {
  return importer.importBatch(restrictedZoneSeeds);
}
