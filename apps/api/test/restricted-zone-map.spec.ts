import type { EntityManager } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';

import { restrictedZoneMapQuerySchema } from '@api/modules/restricted-zones/restricted-zone-map.dto';
import {
  RestrictedZoneSpatialQueryError,
  RestrictedZoneSpatialQueryService,
  toRestrictedZoneMapBoundsWkt,
} from '@api/modules/restricted-zones/restricted-zone-spatial-query.service';

const geometry = {
  coordinates: [
    [
      [
        [105.84, 21.02],
        [105.86, 21.02],
        [105.86, 21.04],
        [105.84, 21.02],
      ],
      [
        [105.845, 21.025],
        [105.85, 21.025],
        [105.845, 21.03],
        [105.845, 21.025],
      ],
    ],
  ],
  type: 'MultiPolygon',
} as const;

describe('restricted-zone map query', () => {
  it('validates a bounded viewport and offset-aware effective time', () => {
    expect(
      restrictedZoneMapQuerySchema.parse({
        east: '106',
        effectiveAt: '2026-08-03T10:00:00.000+07:00',
        north: '22',
        south: '20',
        west: '105',
      }),
    ).toEqual({
      east: 106,
      effectiveAt: '2026-08-03T10:00:00.000+07:00',
      north: 22,
      south: 20,
      west: 105,
    });
    expect(() =>
      restrictedZoneMapQuerySchema.parse({
        east: 105,
        effectiveAt: '2026-08-03',
        north: 20,
        south: 22,
        west: 106,
      }),
    ).toThrow();
  });

  it('creates a closed longitude-latitude viewport polygon', () => {
    expect(toRestrictedZoneMapBoundsWkt({ east: 106, north: 22, south: 20, west: 105 })).toBe(
      'POLYGON((105 20, 106 20, 106 22, 105 22, 105 20))',
    );
    expect(() =>
      toRestrictedZoneMapBoundsWkt({ east: 105, north: 22, south: 20, west: 106 }),
    ).toThrow(RestrictedZoneSpatialQueryError);
  });

  it('uses the shared active/latest/effective lifecycle filter and preserves holes', async () => {
    const query = vi.fn().mockResolvedValue([
      {
        description: 'Published Hanoi zone',
        fetched_at: new Date('2026-08-01T00:00:00.000Z'),
        geometry_geojson: JSON.stringify(geometry),
        geometry_hash: 'a'.repeat(64),
        geometry_srid: 4326,
        id: '8',
        imported_at: new Date('2026-08-01T00:00:00.000Z'),
        name: 'Hanoi zone',
        row_version: 2,
        severity: 'CRITICAL',
        source_name: 'SkyRoute Admin',
        source_issued_at: new Date('2026-07-31T00:00:00.000Z'),
        source_reference: null,
        source_version: 2,
        source_zone_id: 'HAN-001',
        valid_from: new Date('2026-08-01T00:00:00.000Z'),
        valid_until: null,
        zone_type: 'PROHIBITED',
      },
    ]);
    const service = new RestrictedZoneSpatialQueryService();
    const result = await service.findMapZones(
      { query } as unknown as EntityManager,
      new Date('2026-08-03T03:00:00.000Z'),
      { east: 106, north: 22, south: 20, west: 105 },
    );

    const sql = String(query.mock.calls[0]?.[0]);
    expect(sql).toContain('MAX(`source_version`)');
    expect(sql).toContain('`status` = ?');
    expect(sql).toContain('`archived_at` IS NULL');
    expect(sql).toContain('`valid_from` <= ?');
    expect(sql).toContain('MBRIntersects');
    expect(sql).toContain('ST_Intersects');
    expect(result[0]?.id).toBe('SkyRoute Admin:HAN-001:2');
    expect(result[0]?.sourceIssuedAt).toBe('2026-07-31T00:00:00.000Z');
    expect(result[0]?.geometry.coordinates[0]).toHaveLength(2);
    expect(result[0]?.geometry.coordinates[0]?.[1]?.[0]).toEqual([105.845, 21.025]);
  });
});
