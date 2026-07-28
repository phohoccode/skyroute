import { describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';

import { assertAdminId } from '@api/modules/admin/admin-management.dto';
import { AdminRestrictedZonesService } from '@api/modules/admin/admin-restricted-zones.service';
import type { AuditLogService } from '@api/modules/audit/audit-log.service';
import { RestrictedZoneGeometryValidator } from '@api/modules/restricted-zones/restricted-zone-geometry-validator.service';

const multiPolygon = {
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
};

function databaseRow(geometry: unknown = multiPolygon) {
  return {
    altitude_ceiling_m: null,
    altitude_floor_m: null,
    archived_at: null,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    description: 'Fictional active MultiPolygon fixture with two separate polygons.',
    geometry_geojson: JSON.stringify(geometry),
    geometry_hash: 'ca41fd46b3a8e2b87f871ce0410e5943705fff5f9d1061e333336d3811ed1230',
    geometry_summary: JSON.stringify({
      srid: 4326,
      type: 'MultiPolygon',
      validatorVersion: 'legacy-v1',
    }),
    id: 5,
    metadata_version: 'v1',
    name: 'SkyRoute Demo MultiPolygon Zone E',
    published_at: new Date('2026-01-01T00:00:00.000Z'),
    row_version: 1,
    severity: 'WARNING',
    source_name: 'SkyRoute Demo',
    source_reference: 'DEMO_DATA:demo-multipolygon-zone-e',
    source_version: 1,
    source_zone_id: 'demo-multipolygon-zone-e',
    status: 'ACTIVE',
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    valid_from: new Date('2020-01-01T00:00:00.000Z'),
    valid_until: null,
    zone_type: 'WARNING',
  };
}

function serviceFor(row: Readonly<Record<string, unknown>>) {
  const manager = {
    query: vi.fn().mockResolvedValue([row]),
  } as unknown as EntityManager;
  return new AdminRestrictedZonesService(
    { manager } as unknown as DataSource,
    {} as AuditLogService,
    new RestrictedZoneGeometryValidator(),
  );
}

describe('AdminRestrictedZonesService detail mapping', () => {
  it('normalizes the exact legacy MultiPolygon summary that crashed the detail page', async () => {
    const detail = await serviceFor(databaseRow()).get('5');
    const summary = detail.geometrySummary as Readonly<Record<string, unknown>>;

    expect(detail).toMatchObject({
      altitudeCeilingM: null,
      altitudeFloorM: null,
      effectiveTo: null,
      geometry: { type: 'MultiPolygon' },
      id: '5',
    });
    expect(summary).toMatchObject({
      geometryHash: databaseRow().geometry_hash,
      polygonCount: 2,
      ringCount: 2,
      srid: 4326,
      vertexCount: 10,
    });
    expect(summary.bbox).toEqual([106.68, 10.766, 106.684, 10.769]);
    expect(JSON.stringify(detail)).not.toContain('geometry_geojson');
  });

  it('returns a typed safe error for invalid persisted geometry', async () => {
    await expect(
      serviceFor(databaseRow({ type: 'MultiPolygon', coordinates: [] })).get('5'),
    ).rejects.toMatchObject({
      response: {
        code: 'RESTRICTED_ZONE_GEOMETRY_INVALID',
        message: 'Stored restricted zone geometry is invalid.',
      },
      status: 500,
    });
  });

  it.each(['abc', '0', '-1'])('rejects invalid admin id %s as a typed 400', (value) => {
    try {
      assertAdminId(value);
      throw new Error('Expected invalid admin id to be rejected.');
    } catch (error) {
      expect(error).toMatchObject({ response: { code: 'BAD_REQUEST' }, status: 400 });
    }
  });
});
