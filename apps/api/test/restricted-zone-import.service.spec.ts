import { describe, expect, it } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';

import {
  RestrictedZoneImportError,
  RestrictedZoneImportErrorCode,
  RestrictedZoneImportService,
  type RestrictedZoneImportRecord,
} from '@api/modules/restricted-zones/restricted-zone-import.service';
import { restrictedZoneSeeds } from '@api/modules/restricted-zones/restricted-zone.seed';

type StoredZone = Readonly<{
  geometry: string;
  sourceName: string;
  sourceVersion: number;
  sourceZoneId: string;
}>;

function createImportService(): Readonly<{
  rows: StoredZone[];
  service: RestrictedZoneImportService;
}> {
  const rows: StoredZone[] = [];
  const manager = {
    query: (query: string, parameters: readonly unknown[]) => {
      if (query.includes('ST_IsValid')) {
        return Promise.resolve([
          { geometry_is_valid: 1, geometry_srid: 4326, geometry_type: 'MULTIPOLYGON' },
        ]);
      }
      if (query.startsWith('SELECT `id`')) {
        const [geometry, sourceName, sourceZoneId, sourceVersion] = parameters;
        const existing = rows.find(
          (row) =>
            row.sourceName === sourceName &&
            row.sourceZoneId === sourceZoneId &&
            row.sourceVersion === sourceVersion,
        );

        return Promise.resolve(
          existing === undefined
            ? []
            : [{ id: 1, geometry_matches: existing.geometry === geometry ? 1 : 0 }],
        );
      }
      if (query.startsWith('INSERT INTO `restricted_zones`')) {
        const [sourceName, sourceZoneId, sourceVersion, , , geometry] = parameters;

        rows.push({
          geometry: String(geometry),
          sourceName: String(sourceName),
          sourceVersion: Number(sourceVersion),
          sourceZoneId: String(sourceZoneId),
        });
        return Promise.resolve([]);
      }

      throw new Error(`Unexpected query: ${query}`);
    },
  } as unknown as EntityManager;
  const dataSource = {
    transaction: async <T>(
      callback: (transactionManager: EntityManager) => Promise<T>,
    ): Promise<T> => {
      const before = [...rows];

      try {
        return await callback(manager);
      } catch (error: unknown) {
        rows.splice(0, rows.length, ...before);
        throw error;
      }
    },
  } as DataSource;

  return { rows, service: new RestrictedZoneImportService(dataSource) };
}

describe('restricted zone import', () => {
  it('inserts demo records once and skips exact source/version matches without overwriting them', async () => {
    const { rows, service } = createImportService();

    await expect(service.importBatch(restrictedZoneSeeds)).resolves.toEqual({
      inserted: restrictedZoneSeeds.length,
      skipped: 0,
    });
    const existing = rows[0];
    if (existing === undefined) throw new Error('Expected a seeded zone');

    await expect(service.importBatch(restrictedZoneSeeds)).resolves.toEqual({
      inserted: 0,
      skipped: restrictedZoneSeeds.length,
    });
    expect(rows).toHaveLength(restrictedZoneSeeds.length);
    expect(rows[0]).toEqual(existing);
  });

  it('reports a source/version geometry conflict and rolls back a mixed batch', async () => {
    const { rows, service } = createImportService();
    const first = restrictedZoneSeeds[0];
    if (first === undefined) throw new Error('Expected a demo seed');
    await service.importBatch([first]);

    const conflict: RestrictedZoneImportRecord = {
      ...first,
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [106.7, 10.7],
            [106.71, 10.7],
            [106.71, 10.71],
            [106.7, 10.7],
          ],
        ],
      },
    };
    await expect(service.importBatch([conflict])).rejects.toMatchObject({
      code: RestrictedZoneImportErrorCode.DUPLICATE_SOURCE_VERSION,
    });
    expect(rows).toHaveLength(1);

    const invalid: RestrictedZoneImportRecord = {
      ...first,
      sourceZoneId: 'invalid-ring',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [106, 10],
            [107, 10],
            [107, 11],
            [106, 11],
          ],
        ],
      },
    };
    const second = restrictedZoneSeeds[1];
    if (second === undefined) throw new Error('Expected a second demo seed');

    await expect(service.importBatch([second, invalid])).rejects.toBeInstanceOf(
      RestrictedZoneImportError,
    );
    expect(rows).toHaveLength(1);
  });

  it('rejects invalid validity and archive metadata before persistence', async () => {
    const { rows, service } = createImportService();
    const first = restrictedZoneSeeds[0];
    if (first === undefined) throw new Error('Expected a demo seed');
    const invalidValidity: RestrictedZoneImportRecord = {
      ...first,
      sourceZoneId: 'invalid-validity',
      validUntil: first.validFrom,
    };

    await expect(service.importBatch([invalidValidity])).rejects.toMatchObject({
      code: RestrictedZoneImportErrorCode.VALIDITY_INVALID,
    });
    expect(rows).toHaveLength(0);
  });
});
