import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import {
  RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL,
  type RestrictedZoneGeoJson,
  toRestrictedZoneMultiPolygonWkt,
} from './restricted-zone-geometry';
import {
  RestrictedZoneSeverity,
  RestrictedZoneStatus,
  RestrictedZoneType,
} from './entities/restricted-zone.enums';
import { RestrictedZoneGeometryValidator } from './restricted-zone-geometry-validator.service';

export enum RestrictedZoneImportErrorCode {
  DUPLICATE_SOURCE_VERSION = 'RESTRICTED_ZONE_DUPLICATE_SOURCE_VERSION',
  GEOMETRY_INVALID = 'RESTRICTED_ZONE_GEOMETRY_INVALID',
  IMPORT_FAILED = 'RESTRICTED_ZONE_IMPORT_FAILED',
  VALIDITY_INVALID = 'RESTRICTED_ZONE_VALIDITY_INVALID',
}

export class RestrictedZoneImportError extends Error {
  public constructor(
    public readonly code: RestrictedZoneImportErrorCode,
    sourceZoneId?: string,
  ) {
    super(sourceZoneId === undefined ? code : `${code}: ${sourceZoneId}`);
    this.name = 'RestrictedZoneImportError';
  }
}

export type RestrictedZoneImportRecord = Readonly<{
  archivedAt?: Date | null;
  description?: string | null;
  fetchedAt: Date;
  geometry: RestrictedZoneGeoJson;
  name: string;
  severity: RestrictedZoneSeverity;
  sourceIssuedAt?: Date | null;
  sourceLicense?: string | null;
  sourceName: string;
  sourceReference?: string | null;
  sourceVersion: number;
  sourceZoneId: string;
  status: RestrictedZoneStatus;
  validFrom: Date;
  validUntil?: Date | null;
  zoneType: RestrictedZoneType;
}>;

export type RestrictedZoneImportSummary = Readonly<{
  inserted: number;
  skipped: number;
}>;

type DatabaseRow = Readonly<Record<string, unknown>>;

function hasValue(value: string | null | undefined): boolean {
  return value === undefined || value === null || value.trim().length > 0;
}

function isDate(value: Date | null | undefined): value is Date {
  return value instanceof Date && Number.isFinite(value.getTime());
}

function asRows(value: unknown): readonly DatabaseRow[] {
  if (!Array.isArray(value) || !value.every((row) => typeof row === 'object' && row !== null)) {
    throw new RestrictedZoneImportError(RestrictedZoneImportErrorCode.IMPORT_FAILED);
  }

  return value as readonly DatabaseRow[];
}

function numberValue(row: DatabaseRow, key: string): number {
  const value = Number(row[key]);

  if (!Number.isFinite(value)) {
    throw new RestrictedZoneImportError(RestrictedZoneImportErrorCode.GEOMETRY_INVALID);
  }

  return value;
}

function stringValue(row: DatabaseRow, key: string): string {
  const value = row[key];

  if (typeof value !== 'string') {
    throw new RestrictedZoneImportError(RestrictedZoneImportErrorCode.GEOMETRY_INVALID);
  }

  return value;
}

function validateRecord(record: RestrictedZoneImportRecord): void {
  if (
    record.name.trim().length === 0 ||
    record.sourceName.trim().length === 0 ||
    record.sourceZoneId.trim().length === 0 ||
    !hasValue(record.description) ||
    !hasValue(record.sourceReference) ||
    !hasValue(record.sourceLicense)
  ) {
    throw new RestrictedZoneImportError(
      RestrictedZoneImportErrorCode.IMPORT_FAILED,
      record.sourceZoneId,
    );
  }
  if (!Number.isInteger(record.sourceVersion) || record.sourceVersion < 1) {
    throw new RestrictedZoneImportError(
      RestrictedZoneImportErrorCode.IMPORT_FAILED,
      record.sourceZoneId,
    );
  }
  if (!isDate(record.validFrom) || !isDate(record.fetchedAt)) {
    throw new RestrictedZoneImportError(
      RestrictedZoneImportErrorCode.IMPORT_FAILED,
      record.sourceZoneId,
    );
  }

  const validUntil = record.validUntil ?? null;
  const archivedAt = record.archivedAt ?? null;
  const sourceIssuedAt = record.sourceIssuedAt ?? null;

  if (
    (validUntil !== null && (!isDate(validUntil) || validUntil <= record.validFrom)) ||
    (sourceIssuedAt !== null && !isDate(sourceIssuedAt)) ||
    (archivedAt !== null && !isDate(archivedAt))
  ) {
    throw new RestrictedZoneImportError(
      RestrictedZoneImportErrorCode.VALIDITY_INVALID,
      record.sourceZoneId,
    );
  }
  if (
    (record.status === RestrictedZoneStatus.ARCHIVED && archivedAt === null) ||
    (record.status !== RestrictedZoneStatus.ARCHIVED && archivedAt !== null)
  ) {
    throw new RestrictedZoneImportError(
      RestrictedZoneImportErrorCode.IMPORT_FAILED,
      record.sourceZoneId,
    );
  }
}

@Injectable()
export class RestrictedZoneImportService {
  public constructor(
    private readonly dataSource: DataSource,
    private readonly geometryValidator: RestrictedZoneGeometryValidator = new RestrictedZoneGeometryValidator(),
  ) {}

  /**
   * Import is all-or-nothing. Validity is [validFrom, validUntil): the start
   * is included and a non-null end is excluded by the future M6.3 query.
   */
  public async importBatch(
    records: readonly RestrictedZoneImportRecord[],
  ): Promise<RestrictedZoneImportSummary> {
    return this.dataSource.transaction((manager) => this.importWithManager(records, manager));
  }

  public async importWithManager(
    records: readonly RestrictedZoneImportRecord[],
    manager: EntityManager,
  ): Promise<RestrictedZoneImportSummary> {
    let inserted = 0;
    let skipped = 0;

    for (const record of records) {
      validateRecord(record);
      const validation = this.geometryValidator.validate(record.geometry);
      if (!validation.valid || validation.summary === null) {
        throw new RestrictedZoneImportError(
          RestrictedZoneImportErrorCode.GEOMETRY_INVALID,
          record.sourceZoneId,
        );
      }
      const geometry = this.toValidatedGeometry(record);
      await this.validateGeometryWithMySql(manager, geometry, record.sourceZoneId);
      const existingRows = asRows(
        await manager.query(
          [
            'SELECT `id`,',
            `ST_Equals(\`geometry\`, ${RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL})`,
            'AS `geometry_matches`',
            'FROM `restricted_zones`',
            'WHERE `source_name` = ?',
            'AND `source_zone_id` = ?',
            'AND `source_version` = ?',
            'LIMIT 1',
          ].join(' '),
          [geometry, record.sourceName, record.sourceZoneId, record.sourceVersion],
        ),
      );
      const existing = existingRows[0];

      if (existing !== undefined) {
        if (numberValue(existing, 'geometry_matches') !== 1) {
          throw new RestrictedZoneImportError(
            RestrictedZoneImportErrorCode.DUPLICATE_SOURCE_VERSION,
            record.sourceZoneId,
          );
        }

        skipped += 1;
        continue;
      }

      try {
        await manager.query(
          [
            'INSERT INTO `restricted_zones` (',
            '`source_name`, `source_zone_id`, `source_version`, `name`,',
            '`description`, `geometry`, `geometry_hash`, `geometry_summary`,',
            '`metadata_version`, `zone_type`, `severity`, `status`,',
            '`valid_from`, `valid_until`, `source_reference`, `source_license`,',
            '`source_issued_at`, `fetched_at`, `imported_at`, `archived_at`',
            ') VALUES (?, ?, ?, ?, ?,',
            `${RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL}, ?, ?, 'v1',`,
            '?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          ].join(' '),
          [
            record.sourceName,
            record.sourceZoneId,
            record.sourceVersion,
            record.name,
            record.description ?? null,
            geometry,
            validation.summary.geometryHash,
            JSON.stringify(validation.summary),
            record.zoneType,
            record.severity,
            record.status,
            record.validFrom,
            record.validUntil ?? null,
            record.sourceReference ?? null,
            record.sourceLicense ?? null,
            record.sourceIssuedAt ?? null,
            record.fetchedAt,
            new Date(),
            record.archivedAt ?? null,
          ],
        );
      } catch (error: unknown) {
        if (error instanceof RestrictedZoneImportError) throw error;
        throw new RestrictedZoneImportError(
          RestrictedZoneImportErrorCode.IMPORT_FAILED,
          record.sourceZoneId,
        );
      }

      inserted += 1;
    }

    return { inserted, skipped };
  }

  private toValidatedGeometry(record: RestrictedZoneImportRecord): string {
    try {
      return toRestrictedZoneMultiPolygonWkt(record.geometry);
    } catch {
      throw new RestrictedZoneImportError(
        RestrictedZoneImportErrorCode.GEOMETRY_INVALID,
        record.sourceZoneId,
      );
    }
  }

  private async validateGeometryWithMySql(
    manager: EntityManager,
    geometry: string,
    sourceZoneId: string,
  ): Promise<void> {
    try {
      const rows = asRows(
        await manager.query(
          [
            `SELECT ST_IsValid(${RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL}) AS \`geometry_is_valid\`,`,
            `ST_SRID(${RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL}) AS \`geometry_srid\`,`,
            `ST_GeometryType(${RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL}) AS \`geometry_type\``,
          ].join(' '),
          [geometry, geometry, geometry],
        ),
      );
      const validation = rows[0];
      const geometryType =
        validation === undefined ? '' : stringValue(validation, 'geometry_type').toUpperCase();

      if (
        validation === undefined ||
        numberValue(validation, 'geometry_is_valid') !== 1 ||
        numberValue(validation, 'geometry_srid') !== 4326 ||
        !geometryType.endsWith('MULTIPOLYGON')
      ) {
        throw new RestrictedZoneImportError(
          RestrictedZoneImportErrorCode.GEOMETRY_INVALID,
          sourceZoneId,
        );
      }
    } catch (error: unknown) {
      if (error instanceof RestrictedZoneImportError) throw error;
      throw new RestrictedZoneImportError(
        RestrictedZoneImportErrorCode.GEOMETRY_INVALID,
        sourceZoneId,
      );
    }
  }
}
