import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource, type EntityManager, QueryFailedError } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { API_ERROR_CODES } from '@api/common/http/api-error-response';
import { AuditLogService } from '@api/modules/audit/audit-log.service';
import { AuditAction, AuditEntityType } from '@api/modules/audit/entities/audit-log.enums';
import { RestrictedZoneStatus } from '@api/modules/restricted-zones/entities/restricted-zone.enums';
import { toRestrictedZoneMultiPolygonWkt } from '@api/modules/restricted-zones/restricted-zone-geometry';
import {
  RESTRICTED_ZONE_GEOMETRY_POLICY,
  RestrictedZoneGeometryValidator,
  type RestrictedZoneGeometrySummary,
  type RestrictedZoneGeometryValidation,
} from '@api/modules/restricted-zones/restricted-zone-geometry-validator.service';

import type {
  CreateRestrictedZoneVersionDto,
  ListRestrictedZonesQuery,
  RestrictedZoneActionDto,
  RestrictedZoneImportDto,
  RestrictedZoneInputDto,
  UpdateRestrictedZoneDto,
} from './admin-restricted-zones.dto';

type DatabaseRow = Record<string, unknown>;
type ZoneDetail = Readonly<Record<string, unknown>>;
type ValidatedInput = Readonly<{
  input: RestrictedZoneInputDto;
  validation: RestrictedZoneGeometryValidation &
    Readonly<{ summary: RestrictedZoneGeometrySummary }>;
  wkt: string;
}>;

const importFeatureLimit = 100;
const importByteLimit = 2 * 1024 * 1024;

function apiError(
  status: 'badRequest' | 'conflict' | 'internalServerError' | 'notFound',
  code: keyof typeof API_ERROR_CODES,
  message: string,
) {
  const body = { code: API_ERROR_CODES[code], message };
  if (status === 'conflict') return new ConflictException(body);
  if (status === 'internalServerError') return new InternalServerErrorException(body);
  if (status === 'notFound') return new NotFoundException(body);
  return new BadRequestException(body);
}

function toIso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (!(value instanceof Date) && typeof value !== 'string' && typeof value !== 'number')
    return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function nullableDatabaseString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint'
    ? String(value)
    : null;
}

function jsonValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

function rowToZone(row: DatabaseRow, includeGeometry: boolean): ZoneDetail {
  const summary = jsonValue(row.geometry_summary);
  return {
    id: String(row.id),
    name: String(row.name),
    code: String(row.source_zone_id),
    version: Number(row.source_version),
    description: nullableDatabaseString(row.description),
    restrictionType: String(row.zone_type),
    severity: String(row.severity),
    source: String(row.source_name),
    sourceReference: nullableDatabaseString(row.source_reference),
    effectiveFrom: toIso(row.valid_from),
    effectiveTo: toIso(row.valid_until),
    altitudeFloorM: row.altitude_floor_m === null ? null : Number(row.altitude_floor_m),
    altitudeCeilingM: row.altitude_ceiling_m === null ? null : Number(row.altitude_ceiling_m),
    status: String(row.status),
    geometryHash: String(row.geometry_hash),
    geometrySummary: summary,
    metadataVersion: String(row.metadata_version),
    rowVersion: Number(row.row_version),
    publishedAt: toIso(row.published_at),
    archivedAt: toIso(row.archived_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    ...(includeGeometry ? { geometry: jsonValue(row.geometry_geojson) } : {}),
  };
}

function zoneSnapshot(zone: ZoneDetail): Record<string, unknown> {
  const summary = zone.geometrySummary as Record<string, unknown>;
  return {
    id: zone.id,
    family: { code: zone.code, source: zone.source },
    version: zone.version,
    name: zone.name,
    restrictionType: zone.restrictionType,
    severity: zone.severity,
    status: zone.status,
    effectiveFrom: zone.effectiveFrom,
    effectiveTo: zone.effectiveTo,
    altitudeFloorM: zone.altitudeFloorM,
    altitudeCeilingM: zone.altitudeCeilingM,
    source: zone.source,
    geometrySummary: {
      type: summary.type,
      bbox: summary.bbox,
      vertexCount: summary.vertexCount,
      areaSquareMeters: summary.areaSquareMeters,
      geometryHash: zone.geometryHash,
    },
    updatedAt: zone.updatedAt,
  };
}

function sameTime(actual: unknown, expected: string): boolean {
  return toIso(actual) === new Date(expected).toISOString();
}

@Injectable()
export class AdminRestrictedZonesService {
  public constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditLogService,
    private readonly geometryValidator: RestrictedZoneGeometryValidator,
  ) {}

  public async list(query: ListRestrictedZonesQuery) {
    const parameters: unknown[] = [];
    const where: string[] = [];
    if (query.search) {
      where.push('(z.`name` LIKE ? OR z.`source_zone_id` LIKE ?)');
      parameters.push(`%${query.search}%`, `%${query.search}%`);
    }
    if (query.status) {
      where.push('z.`status` = ?');
      parameters.push(query.status);
    }
    if (query.restrictionType) {
      where.push('z.`zone_type` = ?');
      parameters.push(query.restrictionType);
    }
    if (query.source) {
      where.push('z.`source_name` = ?');
      parameters.push(query.source);
    }
    if (query.activeAt) {
      where.push(
        "z.`status` = 'ACTIVE' AND z.`archived_at` IS NULL AND z.`valid_from` <= ? AND (z.`valid_until` IS NULL OR ? < z.`valid_until`)",
      );
      parameters.push(new Date(query.activeAt), new Date(query.activeAt));
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const order =
      query.sort === 'name'
        ? 'z.`name` ASC'
        : query.sort === 'newest'
          ? 'z.`created_at` DESC'
          : 'z.`updated_at` DESC';
    const [countRows, rows] = await Promise.all([
      this.dataSource.query<DatabaseRow[]>(
        `SELECT COUNT(*) AS total FROM \`restricted_zones\` z ${whereSql}`,
        parameters,
      ),
      this.dataSource.query<DatabaseRow[]>(
        `SELECT z.\`id\`, z.\`name\`, z.\`source_zone_id\`, z.\`source_version\`, z.\`description\`, z.\`zone_type\`, z.\`severity\`, z.\`source_name\`, z.\`source_reference\`, z.\`valid_from\`, z.\`valid_until\`, z.\`altitude_floor_m\`, z.\`altitude_ceiling_m\`, z.\`status\`, z.\`geometry_hash\`, z.\`geometry_summary\`, z.\`metadata_version\`, z.\`row_version\`, z.\`published_at\`, z.\`archived_at\`, z.\`created_at\`, z.\`updated_at\` FROM \`restricted_zones\` z ${whereSql} ORDER BY ${order}, z.\`id\` DESC LIMIT ? OFFSET ?`,
        [...parameters, query.pageSize, (query.page - 1) * query.pageSize],
      ),
    ]);
    return {
      items: rows.map((row) => rowToZone(row, false)),
      page: query.page,
      pageSize: query.pageSize,
      total: Number(countRows[0]?.total ?? 0),
    };
  }

  public async get(id: string): Promise<ZoneDetail> {
    return this.find(this.dataSource.manager, id);
  }

  public async preview(input: RestrictedZoneInputDto) {
    const validated = await this.validateInput(this.dataSource.manager, input);
    const overlaps = await this.overlaps(
      this.dataSource.manager,
      validated.wkt,
      input.code,
      input.version,
    );
    return { ...validated.validation, overlaps, policy: RESTRICTED_ZONE_GEOMETRY_POLICY };
  }

  public async create(principal: AuthenticatedPrincipal, input: RestrictedZoneInputDto) {
    try {
      const validated = await this.validateInput(this.dataSource.manager, input);
      return await this.audit.executeRequiredWithAudit(principal, async (manager) => {
        const id = await this.insertDraft(manager, validated);
        const result = await this.find(manager, id);
        return {
          result,
          audit: {
            action: AuditAction.RESTRICTED_ZONE_DRAFT_CREATED,
            entityType: AuditEntityType.RESTRICTED_ZONE,
            entityId: id,
            before: {},
            after: zoneSnapshot(result),
            changedFields: ['created'],
          },
        };
      });
    } catch (error) {
      this.rethrowDuplicate(error);
    }
  }

  public async update(
    principal: AuthenticatedPrincipal,
    id: string,
    input: UpdateRestrictedZoneDto,
  ) {
    return this.audit.executeRequiredWithAudit(principal, async (manager) => {
      const current = await this.lock(manager, id);
      this.requireDraft(current);
      this.requireCurrent(current, input.expectedUpdatedAt);
      const merged: RestrictedZoneInputDto = {
        name: input.name,
        code: String(current.source_zone_id),
        version: Number(current.source_version),
        description: input.description,
        restrictionType: input.restrictionType,
        severity: input.severity,
        source: String(current.source_name),
        sourceReference: input.sourceReference,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo,
        altitudeFloorM: input.altitudeFloorM,
        altitudeCeilingM: input.altitudeCeilingM,
        geometry: input.geometry,
      };
      const validated = await this.validateInput(manager, merged);
      const before = await this.find(manager, id);
      await manager.query(
        [
          'UPDATE `restricted_zones` SET `name`=?, `description`=?,',
          "`geometry`=ST_GeomFromText(?,4326,'axis-order=long-lat'), `geometry_hash`=?, `geometry_summary`=?,",
          '`zone_type`=?, `severity`=?, `valid_from`=?, `valid_until`=?, `altitude_floor_m`=?, `altitude_ceiling_m`=?,',
          '`source_reference`=?, `row_version`=`row_version`+1 WHERE `id`=?',
        ].join(' '),
        [
          merged.name,
          merged.description ?? null,
          validated.wkt,
          validated.validation.summary.geometryHash,
          JSON.stringify(validated.validation.summary),
          merged.restrictionType,
          merged.severity,
          new Date(merged.effectiveFrom),
          merged.effectiveTo ? new Date(merged.effectiveTo) : null,
          merged.altitudeFloorM ?? null,
          merged.altitudeCeilingM ?? null,
          merged.sourceReference ?? null,
          id,
        ],
      );
      const result = await this.find(manager, id);
      return {
        result,
        audit: {
          action: AuditAction.RESTRICTED_ZONE_DRAFT_UPDATED,
          entityType: AuditEntityType.RESTRICTED_ZONE,
          entityId: id,
          before: zoneSnapshot(before),
          after: zoneSnapshot(result),
          changedFields: [
            'altitude',
            'description',
            'effectiveWindow',
            'geometryHash',
            'name',
            'restrictionType',
            'severity',
            'sourceReference',
          ],
        },
      };
    });
  }

  public async publish(
    principal: AuthenticatedPrincipal,
    id: string,
    input: RestrictedZoneActionDto,
  ) {
    return this.audit.executeRequiredWithAudit(principal, async (manager) => {
      const current = await this.lock(manager, id);
      this.requireDraft(current);
      this.requireCurrent(current, input.expectedUpdatedAt);
      if (
        input.expectedGeometryHash &&
        input.expectedGeometryHash !== String(current.geometry_hash)
      ) {
        throw apiError(
          'conflict',
          'RESTRICTED_ZONE_VERSION_CONFLICT',
          'The geometry changed after preview. Preview again before publishing.',
        );
      }
      const detail = await this.find(manager, id);
      const validation = await this.validateInput(manager, {
        name: String(detail.name),
        code: String(detail.code),
        version: Number(detail.version),
        description: detail.description as string | null,
        restrictionType: detail.restrictionType as 'PROHIBITED' | 'WARNING',
        severity: detail.severity as 'INFO' | 'WARNING' | 'CRITICAL',
        source: String(detail.source),
        sourceReference: detail.sourceReference as string | null,
        effectiveFrom: String(detail.effectiveFrom),
        effectiveTo: detail.effectiveTo as string | null,
        altitudeFloorM: detail.altitudeFloorM as number | null,
        altitudeCeilingM: detail.altitudeCeilingM as number | null,
        geometry: detail.geometry,
      });
      if (validation.validation.summary.geometryHash !== String(current.geometry_hash)) {
        throw apiError(
          'conflict',
          'RESTRICTED_ZONE_VERSION_CONFLICT',
          'Stored geometry hash is stale. Save or preview the draft again.',
        );
      }
      await manager.query(
        "UPDATE `restricted_zones` SET `status`='ACTIVE', `published_at`=CURRENT_TIMESTAMP(3), `row_version`=`row_version`+1 WHERE `id`=?",
        [id],
      );
      const result = await this.find(manager, id);
      return {
        result,
        audit: {
          action: AuditAction.RESTRICTED_ZONE_PUBLISHED,
          entityType: AuditEntityType.RESTRICTED_ZONE,
          entityId: id,
          before: zoneSnapshot(detail),
          after: zoneSnapshot(result),
          changedFields: ['publishedAt', 'status'],
        },
      };
    });
  }

  public async archive(
    principal: AuthenticatedPrincipal,
    id: string,
    input: RestrictedZoneActionDto,
  ) {
    return this.audit.executeRequiredWithAudit(principal, async (manager) => {
      const current = await this.lock(manager, id);
      this.requireCurrent(current, input.expectedUpdatedAt);
      if (current.status === RestrictedZoneStatus.ARCHIVED)
        throw apiError(
          'conflict',
          'RESTRICTED_ZONE_STATUS_TRANSITION_INVALID',
          'Restricted zone is already archived.',
        );
      const before = await this.find(manager, id);
      await manager.query(
        "UPDATE `restricted_zones` SET `status`='ARCHIVED', `archived_at`=CURRENT_TIMESTAMP(3), `row_version`=`row_version`+1 WHERE `id`=?",
        [id],
      );
      const result = await this.find(manager, id);
      return {
        result,
        audit: {
          action: AuditAction.RESTRICTED_ZONE_ARCHIVED,
          entityType: AuditEntityType.RESTRICTED_ZONE,
          entityId: id,
          before: zoneSnapshot(before),
          after: zoneSnapshot(result),
          changedFields: ['archivedAt', 'status'],
        },
      };
    });
  }

  public async createVersion(
    principal: AuthenticatedPrincipal,
    id: string,
    input: CreateRestrictedZoneVersionDto,
  ) {
    try {
      return await this.audit.executeRequiredWithAudit(principal, async (manager) => {
        const source = await this.lock(manager, id);
        this.requireCurrent(source, input.expectedUpdatedAt);
        if (source.status === RestrictedZoneStatus.DRAFT)
          throw apiError(
            'conflict',
            'RESTRICTED_ZONE_STATUS_TRANSITION_INVALID',
            'Create a version from an active or archived zone.',
          );
        await manager.query(
          [
            'INSERT INTO `restricted_zones` (`source_name`,`source_zone_id`,`source_version`,`name`,`description`,`geometry`,`geometry_hash`,`geometry_summary`,`metadata_version`,`zone_type`,`severity`,`status`,`valid_from`,`valid_until`,`altitude_floor_m`,`altitude_ceiling_m`,`source_reference`,`source_license`,`source_issued_at`,`fetched_at`,`imported_at`,`archived_at`,`published_at`,`row_version`)',
            "SELECT `source_name`,`source_zone_id`,?,`name`,`description`,`geometry`,`geometry_hash`,`geometry_summary`,`metadata_version`,`zone_type`,`severity`,'DRAFT',`valid_from`,`valid_until`,`altitude_floor_m`,`altitude_ceiling_m`,`source_reference`,`source_license`,`source_issued_at`,CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3),NULL,NULL,1 FROM `restricted_zones` WHERE `id`=?",
          ].join(' '),
          [input.version, id],
        );
        const newId = await this.lastInsertId(manager);
        const result = await this.find(manager, newId);
        const before = await this.find(manager, id);
        return {
          result,
          audit: {
            action: AuditAction.RESTRICTED_ZONE_VERSION_CREATED,
            entityType: AuditEntityType.RESTRICTED_ZONE,
            entityId: newId,
            parent: { entityType: AuditEntityType.RESTRICTED_ZONE, entityId: id },
            before: zoneSnapshot(before),
            after: zoneSnapshot(result),
            changedFields: ['id', 'status', 'version'],
          },
        };
      });
    } catch (error) {
      this.rethrowDuplicate(error);
    }
  }

  public async previewImport(input: RestrictedZoneImportDto) {
    const features = this.parseImport(input.geoJson);
    const results = [];
    for (const [index, feature] of features.entries()) {
      try {
        const validated = await this.validateInput(this.dataSource.manager, feature);
        const overlaps = await this.overlaps(
          this.dataSource.manager,
          validated.wkt,
          feature.code,
          feature.version,
        );
        results.push({
          index,
          importable: overlaps.duplicateVersion === false,
          proposed: feature,
          validation: validated.validation,
          overlaps,
        });
      } catch (error) {
        results.push({
          index,
          importable: false,
          proposed: feature,
          validation: {
            valid: false,
            errors: [
              {
                code: 'IMPORT_INVALID',
                message: error instanceof Error ? error.message : 'Feature is invalid.',
                path: `features.${index}`,
              },
            ],
            warnings: [],
          },
          overlaps: null,
        });
      }
    }
    const previewHash = createHash('sha256')
      .update(
        JSON.stringify(
          results.map((result) => ({
            proposed: result.proposed,
            geometryHash:
              'summary' in result.validation
                ? (result.validation.summary?.geometryHash ?? null)
                : null,
            importable: result.importable,
          })),
        ),
      )
      .digest('hex');
    return {
      featureCount: features.length,
      importable: results.every((result) => result.importable),
      previewHash,
      results,
    };
  }

  public async import(principal: AuthenticatedPrincipal, input: RestrictedZoneImportDto) {
    if (!input.previewHash)
      throw apiError(
        'badRequest',
        'RESTRICTED_ZONE_IMPORT_CONFLICT',
        'A preview hash is required before import.',
      );
    const preview = await this.previewImport(input);
    if (preview.previewHash !== input.previewHash)
      throw apiError(
        'conflict',
        'RESTRICTED_ZONE_IMPORT_CONFLICT',
        'Import content changed after preview. Preview the exact file again.',
      );
    if (!preview.importable)
      throw apiError(
        'badRequest',
        'RESTRICTED_ZONE_IMPORT_INVALID',
        'Import contains blocking validation errors. No zones were created.',
      );
    const features = this.parseImport(input.geoJson);
    const validated = await Promise.all(
      features.map((feature) => this.validateInput(this.dataSource.manager, feature)),
    );
    try {
      return await this.audit.executeRequiredWithAudit(principal, async (manager) => {
        const ids: string[] = [];
        for (const feature of validated) ids.push(await this.insertDraft(manager, feature));
        const hashes = validated.map((entry) => entry.validation.summary.geometryHash);
        const result = {
          createdIds: ids,
          featureCount: ids.length,
          previewHash: preview.previewHash,
        };
        return {
          result,
          audit: {
            action: AuditAction.RESTRICTED_ZONE_IMPORTED,
            entityType: AuditEntityType.RESTRICTED_ZONE,
            entityId: `import:${preview.previewHash.slice(0, 16)}`,
            before: {},
            after: {
              createdIds: ids,
              featureCount: ids.length,
              geometryHashes: hashes,
              sourceFileHash: preview.previewHash,
            },
            changedFields: ['imported'],
          },
        };
      });
    } catch (error) {
      this.rethrowDuplicate(error);
    }
  }

  private async validateInput(
    manager: EntityManager,
    input: RestrictedZoneInputDto,
  ): Promise<ValidatedInput> {
    const from = new Date(input.effectiveFrom);
    const until = input.effectiveTo ? new Date(input.effectiveTo) : null;
    if (
      !Number.isFinite(from.getTime()) ||
      (until && (!Number.isFinite(until.getTime()) || until <= from))
    )
      throw apiError(
        'badRequest',
        'RESTRICTED_ZONE_EFFECTIVE_WINDOW_INVALID',
        'Effective end must be later than effective start.',
      );
    if (
      input.altitudeFloorM !== null &&
      input.altitudeFloorM !== undefined &&
      input.altitudeCeilingM !== null &&
      input.altitudeCeilingM !== undefined &&
      input.altitudeFloorM > input.altitudeCeilingM
    )
      throw apiError(
        'badRequest',
        'RESTRICTED_ZONE_ALTITUDE_RANGE_INVALID',
        'Altitude floor cannot exceed altitude ceiling.',
      );
    const validation = this.geometryValidator.validate(input.geometry);
    if (
      !validation.valid ||
      validation.normalizedGeometry === null ||
      validation.summary === null
    ) {
      const tooComplex = validation.errors.some((entry) => entry.code === 'GEOMETRY_TOO_COMPLEX');
      throw apiError(
        'badRequest',
        tooComplex ? 'RESTRICTED_ZONE_GEOMETRY_TOO_COMPLEX' : 'RESTRICTED_ZONE_GEOMETRY_INVALID',
        validation.errors[0]?.message ?? 'Restricted zone geometry is invalid.',
      );
    }
    const wkt = toRestrictedZoneMultiPolygonWkt(validation.normalizedGeometry);
    const rows = await manager.query<DatabaseRow[]>(
      "SELECT ST_IsValid(ST_GeomFromText(?,4326,'axis-order=long-lat')) AS valid, ST_SRID(ST_GeomFromText(?,4326,'axis-order=long-lat')) AS srid, ST_GeometryType(ST_GeomFromText(?,4326,'axis-order=long-lat')) AS geometry_type",
      [wkt, wkt, wkt],
    );
    if (
      Number(rows[0]?.valid) !== 1 ||
      Number(rows[0]?.srid) !== 4326 ||
      String(rows[0]?.geometry_type) !== 'MULTIPOLYGON'
    )
      throw apiError(
        'badRequest',
        'RESTRICTED_ZONE_GEOMETRY_INVALID',
        'MySQL rejected the normalized SRID 4326 geometry.',
      );
    return { input, validation: { ...validation, summary: validation.summary }, wkt };
  }

  private async insertDraft(manager: EntityManager, validated: ValidatedInput): Promise<string> {
    const value = validated.input;
    await manager.query(
      [
        'INSERT INTO `restricted_zones` (`source_name`,`source_zone_id`,`source_version`,`name`,`description`,`geometry`,`geometry_hash`,`geometry_summary`,`metadata_version`,`zone_type`,`severity`,`status`,`valid_from`,`valid_until`,`altitude_floor_m`,`altitude_ceiling_m`,`source_reference`,`source_license`,`source_issued_at`,`fetched_at`,`imported_at`,`archived_at`,`published_at`,`row_version`)',
        "VALUES (?,?,?,?,?,ST_GeomFromText(?,4326,'axis-order=long-lat'),?,?, 'v1',?,?,'DRAFT',?,?,?,?,?,NULL,NULL,CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3),NULL,NULL,1)",
      ].join(' '),
      [
        value.source,
        value.code,
        value.version,
        value.name,
        value.description ?? null,
        validated.wkt,
        validated.validation.summary.geometryHash,
        JSON.stringify(validated.validation.summary),
        value.restrictionType,
        value.severity,
        new Date(value.effectiveFrom),
        value.effectiveTo ? new Date(value.effectiveTo) : null,
        value.altitudeFloorM ?? null,
        value.altitudeCeilingM ?? null,
        value.sourceReference ?? null,
      ],
    );
    return this.lastInsertId(manager);
  }

  private async lastInsertId(manager: EntityManager): Promise<string> {
    const rows = await manager.query<DatabaseRow[]>('SELECT LAST_INSERT_ID() AS id');
    return String(rows[0]?.id);
  }

  private async find(manager: EntityManager, id: string): Promise<ZoneDetail> {
    const rows = await manager.query<DatabaseRow[]>(
      'SELECT z.*, ST_AsGeoJSON(z.`geometry`, 7, 0) AS geometry_geojson FROM `restricted_zones` z WHERE z.`id`=? LIMIT 1',
      [id],
    );
    if (!rows[0])
      throw apiError('notFound', 'RESTRICTED_ZONE_NOT_FOUND', 'Restricted zone was not found.');
    const row = rows[0];
    const validation = this.geometryValidator.validate(jsonValue(row.geometry_geojson));
    if (!validation.valid || validation.normalizedGeometry === null || validation.summary === null)
      throw apiError(
        'internalServerError',
        'RESTRICTED_ZONE_GEOMETRY_INVALID',
        'Stored restricted zone geometry is invalid.',
      );
    return rowToZone(
      {
        ...row,
        geometry_geojson: validation.normalizedGeometry,
        geometry_summary: {
          ...validation.summary,
          geometryHash: String(row.geometry_hash),
        },
      },
      true,
    );
  }

  private async lock(manager: EntityManager, id: string): Promise<DatabaseRow> {
    const rows = await manager.query<DatabaseRow[]>(
      'SELECT * FROM `restricted_zones` WHERE `id`=? FOR UPDATE',
      [id],
    );
    if (!rows[0])
      throw apiError('notFound', 'RESTRICTED_ZONE_NOT_FOUND', 'Restricted zone was not found.');
    return rows[0];
  }

  private requireDraft(row: DatabaseRow): void {
    if (row.status !== RestrictedZoneStatus.DRAFT)
      throw apiError(
        'conflict',
        'RESTRICTED_ZONE_DRAFT_REQUIRED',
        'Only draft restricted zones can be edited or published.',
      );
  }

  private requireCurrent(row: DatabaseRow, expected: string): void {
    if (!sameTime(row.updated_at, expected))
      throw apiError(
        'conflict',
        'RESTRICTED_ZONE_VERSION_CONFLICT',
        'Restricted zone changed since the page loaded. Refresh and try again.',
      );
  }

  private async overlaps(manager: EntityManager, wkt: string, code: string, version: number) {
    const rows = await manager.query<DatabaseRow[]>(
      "SELECT `id`,`source_name`,`source_zone_id`,`source_version`,`name`,`status`, ST_Equals(`geometry`,ST_GeomFromText(?,4326,'axis-order=long-lat')) AS exact FROM `restricted_zones` WHERE (`source_zone_id`=? AND `source_version`=?) OR (`status`='ACTIVE' AND ST_Intersects(`geometry`,ST_GeomFromText(?,4326,'axis-order=long-lat'))) LIMIT 25",
      [wkt, code, version, wkt],
    );
    return {
      duplicateVersion: rows.some(
        (row) => row.source_zone_id === code && Number(row.source_version) === version,
      ),
      exactGeometry: rows.some((row) => Number(row.exact) === 1),
      intersections: rows.map((row) => ({
        id: String(row.id),
        code: String(row.source_zone_id),
        version: Number(row.source_version),
        name: String(row.name),
        status: String(row.status),
        exact: Number(row.exact) === 1,
      })),
    };
  }

  private parseImport(value: unknown): RestrictedZoneInputDto[] {
    let bytes = 0;
    try {
      bytes = Buffer.byteLength(JSON.stringify(value), 'utf8');
    } catch {
      throw apiError('badRequest', 'RESTRICTED_ZONE_IMPORT_INVALID', 'GeoJSON must be valid JSON.');
    }
    if (bytes > importByteLimit)
      throw apiError(
        'badRequest',
        'RESTRICTED_ZONE_IMPORT_TOO_LARGE',
        'GeoJSON import exceeds the 2 MiB limit.',
      );
    const record =
      typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
    if (!record)
      throw apiError('badRequest', 'RESTRICTED_ZONE_IMPORT_INVALID', 'GeoJSON object is required.');
    const rawFeatures =
      record.type === 'FeatureCollection'
        ? record.features
        : record.type === 'Feature'
          ? [record]
          : record.type === 'Polygon' || record.type === 'MultiPolygon'
            ? [{ type: 'Feature', geometry: record, properties: {} }]
            : null;
    if (!Array.isArray(rawFeatures) || rawFeatures.length === 0)
      throw apiError(
        'badRequest',
        'RESTRICTED_ZONE_IMPORT_INVALID',
        'Use a Feature, FeatureCollection, Polygon, or MultiPolygon.',
      );
    if (rawFeatures.length > importFeatureLimit)
      throw apiError(
        'badRequest',
        'RESTRICTED_ZONE_IMPORT_TOO_LARGE',
        'GeoJSON import exceeds 100 features.',
      );
    return rawFeatures.map((raw, index) => {
      const feature =
        typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
      const properties =
        typeof feature.properties === 'object' && feature.properties !== null
          ? (feature.properties as Record<string, unknown>)
          : {};
      const string = (key: string, fallback: string) =>
        typeof properties[key] === 'string' ? String(properties[key]) : fallback;
      const nullableString = (key: string) =>
        typeof properties[key] === 'string' && String(properties[key]).trim()
          ? String(properties[key])
          : null;
      const number = (key: string) =>
        typeof properties[key] === 'number' ? properties[key] : null;
      return {
        name: string('name', `Imported restricted zone ${index + 1}`),
        code: string('code', `IMPORT-${index + 1}`),
        version:
          typeof properties.version === 'number' && Number.isInteger(properties.version)
            ? properties.version
            : 1,
        description: nullableString('description'),
        restrictionType: properties.restrictionType === 'WARNING' ? 'WARNING' : 'PROHIBITED',
        severity:
          properties.severity === 'INFO' || properties.severity === 'WARNING'
            ? properties.severity
            : 'CRITICAL',
        source: string('source', 'Admin GeoJSON import'),
        sourceReference: nullableString('sourceReference'),
        effectiveFrom: string('effectiveFrom', new Date(0).toISOString()),
        effectiveTo: nullableString('effectiveTo'),
        altitudeFloorM: number('altitudeFloorM'),
        altitudeCeilingM: number('altitudeCeilingM'),
        geometry: feature.geometry ?? record,
      };
    });
  }

  private rethrowDuplicate(error: unknown): never {
    if (
      error instanceof QueryFailedError &&
      String((error as { driverError?: { code?: unknown } }).driverError?.code) === 'ER_DUP_ENTRY'
    )
      throw apiError(
        'conflict',
        'RESTRICTED_ZONE_VERSION_ALREADY_EXISTS',
        'This restricted zone code and version already exist.',
      );
    throw error;
  }
}
