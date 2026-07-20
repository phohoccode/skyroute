import { describe, expect, it } from 'vitest';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';

import { CreateRestrictedZoneSchema1784531000000 } from '@api/database/migrations/1784531000000-CreateRestrictedZoneSchema';
import { RestrictedZone } from '@api/modules/restricted-zones/entities/restricted-zone.entity';
import {
  RestrictedZoneSeverity,
  RestrictedZoneStatus,
  RestrictedZoneType,
} from '@api/modules/restricted-zones/entities/restricted-zone.enums';

describe('restricted zone schema metadata', () => {
  const metadata = getMetadataArgsStorage();

  it('defines a SRID 4326 MultiPolygon with source identity and query indexes', () => {
    const table = metadata.tables.find((item) => item.target === RestrictedZone);
    const geometry = metadata
      .filterColumns(RestrictedZone)
      .find((item) => item.propertyName === 'geometry');
    const sourceIdentity = metadata
      .filterIndices(RestrictedZone)
      .find(
        (item) => item.name === 'uq_restricted_zones_source_name_source_zone_id_source_version',
      );
    const validityIndex = metadata
      .filterIndices(RestrictedZone)
      .find((item) => item.name === 'idx_restricted_zones_status_valid_from_valid_until');
    const spatialIndex = metadata
      .filterIndices(RestrictedZone)
      .find((item) => item.name === 'idx_restricted_zones_geometry');

    expect(table?.name).toBe('restricted_zones');
    expect(Object.values(RestrictedZoneType)).toEqual(['PROHIBITED', 'WARNING']);
    expect(Object.values(RestrictedZoneSeverity)).toEqual(['INFO', 'WARNING', 'CRITICAL']);
    expect(Object.values(RestrictedZoneStatus)).toEqual(['ACTIVE', 'INACTIVE', 'ARCHIVED']);
    expect(geometry?.options).toMatchObject({
      spatialFeatureType: 'MultiPolygon',
      srid: 4326,
      type: 'multipolygon',
    });
    expect(sourceIdentity).toMatchObject({
      columns: ['sourceName', 'sourceZoneId', 'sourceVersion'],
      unique: true,
    });
    expect(validityIndex).toMatchObject({ columns: ['status', 'validFrom', 'validUntil'] });
    expect(spatialIndex).toMatchObject({ columns: ['geometry'], spatial: true });
  });

  it('creates and rolls back the MySQL spatial schema and constraints', async () => {
    const queries: string[] = [];
    const queryRunner = {
      query: (query: string) => {
        queries.push(query);
        return Promise.resolve([]);
      },
    } as unknown as QueryRunner;
    const migration = new CreateRestrictedZoneSchema1784531000000();

    await migration.up(queryRunner);
    const schema = queries.join('\n');

    expect(schema).toContain('CREATE TABLE `restricted_zones`');
    expect(schema).toContain('MULTIPOLYGON SRID 4326 NOT NULL');
    expect(schema).toContain('SPATIAL INDEX `idx_restricted_zones_geometry`');
    expect(schema).toContain('uq_restricted_zones_source_name_source_zone_id_source_version');
    expect(schema).toContain('idx_restricted_zones_status_valid_from_valid_until');
    expect(schema).toContain('chk_restricted_zones_validity');
    expect(schema).toContain('chk_restricted_zones_archive_status');
    expect(schema).toContain('ENGINE=InnoDB');
    expect(schema).toContain('utf8mb4_0900_ai_ci');

    await migration.down(queryRunner);
    expect(queries.at(-1)).toBe('DROP TABLE `restricted_zones`');
  });
});
