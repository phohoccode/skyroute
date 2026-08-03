import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import type { AnalysisSegment } from '@api/modules/analyses/entities/analysis-segment.entity';
import { toAnalysisSegmentLineStringWkt } from '@api/modules/analyses/analysis-segment-geometry';

import {
  RESTRICTED_ZONE_AXIS_ORDER,
  RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL,
} from './restricted-zone-geometry';
import {
  toRestrictedZoneMultiPolygonGeoJson,
  type RestrictedZoneMultiPolygonGeoJson,
} from './restricted-zone-geojson';
import {
  RestrictedZoneSeverity,
  RestrictedZoneStatus,
  RestrictedZoneType,
} from './entities/restricted-zone.enums';

export type RestrictedZonePoint = Readonly<{
  latitude: number;
  longitude: number;
}>;

export type RestrictedZoneEvaluationKind = 'CLEAR' | 'INTERSECTS' | 'NEAR';

export type RestrictedZoneMapBounds = Readonly<{
  east: number;
  north: number;
  south: number;
  west: number;
}>;

export type RestrictedZoneMapRecord = Readonly<{
  description: string | null;
  fetchedAt: string;
  geometry: RestrictedZoneMultiPolygonGeoJson;
  geometryHash: string;
  id: string;
  importedAt: string;
  name: string;
  rowVersion: number;
  severity: RestrictedZoneSeverity;
  sourceIssuedAt: string | null;
  source: Readonly<{
    name: string;
    reference: string | null;
    version: number;
    zoneId: string;
  }>;
  type: RestrictedZoneType;
  validity: Readonly<{ from: string; until: string | null }>;
}>;

export type RestrictedZoneEvaluation = Readonly<{
  distanceMeters: number;
  intersectionGeometryType: string | null;
  kind: RestrictedZoneEvaluationKind;
  representativeLocation: RestrictedZonePoint;
  segment: AnalysisSegment;
  zone: Readonly<{
    archivedAt: Date | null;
    fetchedAt: Date;
    id: string;
    geometryHash: string | null;
    importedAt: Date;
    name: string;
    sourceIssuedAt: Date | null;
    sourceName: string;
    sourceReference: string | null;
    sourceVersion: number;
    sourceZoneId: string;
    validFrom: Date;
    validUntil: Date | null;
    severity: RestrictedZoneSeverity;
    zoneType: RestrictedZoneType;
  }>;
}>;

type DatabaseRow = Readonly<Record<string, unknown>>;

const activeVersionJoinSql = [
  'INNER JOIN (',
  '  SELECT `source_name`, `source_zone_id`, MAX(`source_version`) AS `source_version`',
  '  FROM `restricted_zones`',
  '  WHERE `status` = ?',
  '    AND `archived_at` IS NULL',
  '    AND `valid_from` <= ?',
  '    AND (`valid_until` IS NULL OR ? < `valid_until`)',
  '  GROUP BY `source_name`, `source_zone_id`',
  ') current_version',
  '  ON current_version.`source_name` = z.`source_name`',
  ' AND current_version.`source_zone_id` = z.`source_zone_id`',
  ' AND current_version.`source_version` = z.`source_version`',
].join(' ');

const activeZoneWhereSql = [
  'z.`status` = ?',
  'z.`archived_at` IS NULL',
  'z.`valid_from` <= ?',
  '(z.`valid_until` IS NULL OR ? < z.`valid_until`)',
].join(' AND ');

function activeZoneParameters(effectiveAt: Date): readonly unknown[] {
  return [
    RestrictedZoneStatus.ACTIVE,
    effectiveAt,
    effectiveAt,
    RestrictedZoneStatus.ACTIVE,
    effectiveAt,
    effectiveAt,
  ];
}

function asRows(value: unknown): readonly DatabaseRow[] {
  if (!Array.isArray(value) || !value.every((row) => typeof row === 'object' && row !== null)) {
    throw new RestrictedZoneSpatialQueryError('RESTRICTED_ZONE_DATA_UNAVAILABLE');
  }

  return value as readonly DatabaseRow[];
}

function stringValue(row: DatabaseRow, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') {
    throw new RestrictedZoneSpatialQueryError('RESTRICTED_ZONE_GEOMETRY_INVALID');
  }

  return value;
}

function nullableStringValue(row: DatabaseRow, key: string): string | null {
  const value = row[key];
  if (value === null) return null;
  if (typeof value !== 'string') {
    throw new RestrictedZoneSpatialQueryError('RESTRICTED_ZONE_GEOMETRY_INVALID');
  }

  return value;
}

function optionalStringValue(row: DatabaseRow, key: string): string | null {
  return row[key] === undefined ? null : nullableStringValue(row, key);
}

function numberValue(row: DatabaseRow, key: string): number {
  const parsed = Number(row[key]);
  if (!Number.isFinite(parsed)) {
    throw new RestrictedZoneSpatialQueryError('RESTRICTED_ZONE_DISTANCE_CALCULATION_FAILED');
  }

  return parsed;
}

function dateValue(row: DatabaseRow, key: string): Date {
  const value = row[key];
  const date = value instanceof Date ? value : new Date(String(value));
  if (!Number.isFinite(date.getTime())) {
    throw new RestrictedZoneSpatialQueryError('RESTRICTED_ZONE_DATA_UNAVAILABLE');
  }

  return date;
}

function nullableDateValue(row: DatabaseRow, key: string): Date | null {
  return row[key] === null ? null : dateValue(row, key);
}

function enumValue<T extends string>(value: string, values: readonly T[]): T {
  if (!values.includes(value as T)) {
    throw new RestrictedZoneSpatialQueryError('RESTRICTED_ZONE_DATA_UNAVAILABLE');
  }

  return value as T;
}

function pointFromIntersectionWkt(value: string): RestrictedZonePoint {
  // ST_Intersection may yield a point, line, multilinestring, or collection.
  // Its first coordinate is the stable UI focus point for an intersecting segment.
  const match = /(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/.exec(value);
  if (match === null) {
    throw new RestrictedZoneSpatialQueryError('RESTRICTED_ZONE_GEOMETRY_INVALID');
  }

  const longitude = Number(match[1]);
  const latitude = Number(match[2]);
  if (
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude) ||
    longitude < -180 ||
    longitude > 180 ||
    latitude < -90 ||
    latitude > 90
  ) {
    throw new RestrictedZoneSpatialQueryError('RESTRICTED_ZONE_GEOMETRY_INVALID');
  }

  return { latitude, longitude };
}

export function toRestrictedZoneCandidateEnvelopeWkt(
  segment: Pick<AnalysisSegment, 'fromLatitude' | 'fromLongitude' | 'toLatitude' | 'toLongitude'>,
  warningDistanceMeters: number,
): string {
  const fromLatitude = Number(segment.fromLatitude);
  const fromLongitude = Number(segment.fromLongitude);
  const toLatitude = Number(segment.toLatitude);
  const toLongitude = Number(segment.toLongitude);
  const midpointLatitude = (fromLatitude + toLatitude) / 2;
  const latitudePadding = Math.max(warningDistanceMeters / 110_574, 0.000_001);
  const longitudeScale = Math.max(Math.abs(Math.cos((midpointLatitude * Math.PI) / 180)), 0.01);
  const longitudePadding = Math.max(warningDistanceMeters / (111_320 * longitudeScale), 0.000_001);
  const minLatitude = Math.max(-90, Math.min(fromLatitude, toLatitude) - latitudePadding);
  const maxLatitude = Math.min(90, Math.max(fromLatitude, toLatitude) + latitudePadding);
  const crossesAntimeridian = Math.abs(fromLongitude - toLongitude) > 180;
  const minLongitude = crossesAntimeridian
    ? -180
    : Math.max(-180, Math.min(fromLongitude, toLongitude) - longitudePadding);
  const maxLongitude = crossesAntimeridian
    ? 180
    : Math.min(180, Math.max(fromLongitude, toLongitude) + longitudePadding);

  return `POLYGON((${minLongitude} ${minLatitude}, ${maxLongitude} ${minLatitude}, ${maxLongitude} ${maxLatitude}, ${minLongitude} ${maxLatitude}, ${minLongitude} ${minLatitude}))`;
}

export function toRestrictedZoneMapBoundsWkt(bounds: RestrictedZoneMapBounds): string {
  const values = [bounds.west, bounds.south, bounds.east, bounds.north];
  if (
    !values.every(Number.isFinite) ||
    bounds.west < -180 ||
    bounds.east > 180 ||
    bounds.south < -90 ||
    bounds.north > 90 ||
    bounds.west >= bounds.east ||
    bounds.south >= bounds.north
  ) {
    throw new RestrictedZoneSpatialQueryError('RESTRICTED_ZONE_GEOMETRY_INVALID');
  }

  return `POLYGON((${bounds.west} ${bounds.south}, ${bounds.east} ${bounds.south}, ${bounds.east} ${bounds.north}, ${bounds.west} ${bounds.north}, ${bounds.west} ${bounds.south}))`;
}

export class RestrictedZoneSpatialQueryError extends Error {
  public constructor(
    public readonly code:
      | 'RESTRICTED_ZONE_DATA_UNAVAILABLE'
      | 'RESTRICTED_ZONE_DISTANCE_CALCULATION_FAILED'
      | 'RESTRICTED_ZONE_GEOMETRY_INVALID'
      | 'RESTRICTED_ZONE_SCHEDULED_TIME_REQUIRED',
    options?: ErrorOptions,
  ) {
    super(code, options);
    this.name = 'RestrictedZoneSpatialQueryError';
  }
}

/** Owns active-zone and MySQL Spatial SQL so the analysis worker stays orchestration-only. */
@Injectable()
export class RestrictedZoneSpatialQueryService {
  public async findMapZones(
    manager: EntityManager,
    effectiveAt: Date,
    bounds: RestrictedZoneMapBounds,
  ): Promise<readonly RestrictedZoneMapRecord[]> {
    if (!Number.isFinite(effectiveAt.getTime())) {
      throw new RestrictedZoneSpatialQueryError('RESTRICTED_ZONE_SCHEDULED_TIME_REQUIRED');
    }

    const boundsWkt = toRestrictedZoneMapBoundsWkt(bounds);
    try {
      const rows = asRows(
        await manager.query(
          [
            'SELECT z.`id`, z.`name`, z.`description`, z.`geometry_hash`, z.`row_version`,',
            'z.`source_name`, z.`source_zone_id`, z.`source_version`, z.`source_reference`,',
            'z.`zone_type`, z.`severity`, z.`valid_from`, z.`valid_until`,',
            'z.`fetched_at`, z.`imported_at`, z.`source_issued_at`,',
            'ST_SRID(z.`geometry`) AS `geometry_srid`,',
            'ST_AsGeoJSON(z.`geometry`) AS `geometry_geojson`',
            'FROM `restricted_zones` z',
            activeVersionJoinSql,
            `WHERE ${activeZoneWhereSql}`,
            `  AND MBRIntersects(z.\`geometry\`, ${RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL})`,
            `  AND ST_Intersects(z.\`geometry\`, ${RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL})`,
            'ORDER BY z.`source_name`, z.`source_zone_id`, z.`source_version`, z.`id`',
          ].join(' '),
          [...activeZoneParameters(effectiveAt), boundsWkt, boundsWkt],
        ),
      );

      return rows.map((row) => this.toMapRecord(row));
    } catch (error: unknown) {
      if (error instanceof RestrictedZoneSpatialQueryError) throw error;
      throw new RestrictedZoneSpatialQueryError('RESTRICTED_ZONE_DATA_UNAVAILABLE', {
        cause: error,
      });
    }
  }

  public async evaluateSegments(
    manager: EntityManager,
    scheduledAt: Date,
    segments: readonly AnalysisSegment[],
    warningDistanceMeters: number,
  ): Promise<readonly RestrictedZoneEvaluation[]> {
    if (!Number.isFinite(scheduledAt.getTime())) {
      throw new RestrictedZoneSpatialQueryError('RESTRICTED_ZONE_SCHEDULED_TIME_REQUIRED');
    }
    if (!Number.isFinite(warningDistanceMeters) || warningDistanceMeters < 0) {
      throw new RestrictedZoneSpatialQueryError('RESTRICTED_ZONE_DISTANCE_CALCULATION_FAILED');
    }

    const evaluations: RestrictedZoneEvaluation[] = [];
    for (const segment of segments) {
      evaluations.push(
        ...(await this.evaluateSegment(manager, scheduledAt, segment, warningDistanceMeters)),
      );
    }

    return evaluations.toSorted((left, right) => {
      const bySegment = left.segment.segmentIndex - right.segment.segmentIndex;
      if (bySegment !== 0) return bySegment;

      return left.zone.id.localeCompare(right.zone.id);
    });
  }

  private async evaluateSegment(
    manager: EntityManager,
    scheduledAt: Date,
    segment: AnalysisSegment,
    warningDistanceMeters: number,
  ): Promise<readonly RestrictedZoneEvaluation[]> {
    let segmentWkt: string;
    try {
      segmentWkt = toAnalysisSegmentLineStringWkt(segment);
    } catch {
      throw new RestrictedZoneSpatialQueryError('RESTRICTED_ZONE_GEOMETRY_INVALID');
    }

    let rows: readonly DatabaseRow[];
    try {
      const candidateEnvelopeWkt = toRestrictedZoneCandidateEnvelopeWkt(
        segment,
        warningDistanceMeters,
      );
      rows = asRows(
        await manager.query(
          [
            'SELECT z.`id`, z.`name`, z.`geometry_hash`, z.`source_name`, z.`source_zone_id`, z.`source_version`,',
            'z.`zone_type`, z.`severity`, z.`valid_from`, z.`valid_until`, z.`archived_at`,',
            'z.`fetched_at`, z.`imported_at`, z.`source_issued_at`, z.`source_reference`,',
            `ST_Intersects(${RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL}, z.\`geometry\`) AS \`intersects\`,`,
            `ST_Distance(${RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL}, z.\`geometry\`, 'metre') AS \`distance_meters\`,`,
            `ST_GeometryType(ST_Intersection(${RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL}, z.\`geometry\`)) AS \`intersection_geometry_type\`,`,
            `ST_AsText(ST_Intersection(${RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL}, z.\`geometry\`), 'axis-order=${RESTRICTED_ZONE_AXIS_ORDER}') AS \`intersection_wkt\``,
            'FROM `restricted_zones` z',
            activeVersionJoinSql,
            `WHERE ${activeZoneWhereSql}`,
            `  AND MBRIntersects(z.\`geometry\`, ${RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL})`,
            'ORDER BY z.`source_name`, z.`source_zone_id`, z.`source_version`, z.`id`',
          ].join(' '),
          [
            segmentWkt,
            segmentWkt,
            segmentWkt,
            segmentWkt,
            ...activeZoneParameters(scheduledAt),
            candidateEnvelopeWkt,
          ],
        ),
      );
    } catch (error: unknown) {
      if (error instanceof RestrictedZoneSpatialQueryError) throw error;
      throw new RestrictedZoneSpatialQueryError('RESTRICTED_ZONE_DATA_UNAVAILABLE', {
        cause: error,
      });
    }

    return rows.map((row) => this.toEvaluation(row, segment, warningDistanceMeters));
  }

  private toEvaluation(
    row: DatabaseRow,
    segment: AnalysisSegment,
    warningDistanceMeters: number,
  ): RestrictedZoneEvaluation {
    const intersects = numberValue(row, 'intersects') === 1;
    const distanceMeters = numberValue(row, 'distance_meters');
    const zoneType = enumValue(stringValue(row, 'zone_type'), Object.values(RestrictedZoneType));
    const intersectionWkt = nullableStringValue(row, 'intersection_wkt');
    const midpoint = {
      latitude: (Number(segment.fromLatitude) + Number(segment.toLatitude)) / 2,
      longitude: (Number(segment.fromLongitude) + Number(segment.toLongitude)) / 2,
    };
    const kind: RestrictedZoneEvaluationKind = intersects
      ? 'INTERSECTS'
      : zoneType === RestrictedZoneType.PROHIBITED && distanceMeters <= warningDistanceMeters
        ? 'NEAR'
        : 'CLEAR';

    return {
      distanceMeters: intersects ? 0 : distanceMeters,
      intersectionGeometryType: intersects
        ? nullableStringValue(row, 'intersection_geometry_type')
        : null,
      kind,
      representativeLocation:
        intersects && intersectionWkt !== null
          ? pointFromIntersectionWkt(intersectionWkt)
          : midpoint,
      segment,
      zone: {
        archivedAt: nullableDateValue(row, 'archived_at'),
        fetchedAt: dateValue(row, 'fetched_at'),
        id: stringValue(row, 'id'),
        geometryHash: optionalStringValue(row, 'geometry_hash'),
        importedAt: dateValue(row, 'imported_at'),
        name: stringValue(row, 'name'),
        severity: enumValue(stringValue(row, 'severity'), Object.values(RestrictedZoneSeverity)),
        sourceIssuedAt: nullableDateValue(row, 'source_issued_at'),
        sourceName: stringValue(row, 'source_name'),
        sourceReference: nullableStringValue(row, 'source_reference'),
        sourceVersion: numberValue(row, 'source_version'),
        sourceZoneId: stringValue(row, 'source_zone_id'),
        validFrom: dateValue(row, 'valid_from'),
        validUntil: nullableDateValue(row, 'valid_until'),
        zoneType,
      },
    };
  }

  private toMapRecord(row: DatabaseRow): RestrictedZoneMapRecord {
    if (numberValue(row, 'geometry_srid') !== 4326) {
      throw new RestrictedZoneSpatialQueryError('RESTRICTED_ZONE_GEOMETRY_INVALID');
    }

    return {
      description: nullableStringValue(row, 'description'),
      fetchedAt: dateValue(row, 'fetched_at').toISOString(),
      geometry: toRestrictedZoneMultiPolygonGeoJson(row.geometry_geojson),
      geometryHash: stringValue(row, 'geometry_hash'),
      id: `${stringValue(row, 'source_name')}:${stringValue(row, 'source_zone_id')}:${numberValue(row, 'source_version')}`,
      importedAt: dateValue(row, 'imported_at').toISOString(),
      name: stringValue(row, 'name'),
      rowVersion: numberValue(row, 'row_version'),
      severity: enumValue(stringValue(row, 'severity'), Object.values(RestrictedZoneSeverity)),
      sourceIssuedAt: nullableDateValue(row, 'source_issued_at')?.toISOString() ?? null,
      source: {
        name: stringValue(row, 'source_name'),
        reference: nullableStringValue(row, 'source_reference'),
        version: numberValue(row, 'source_version'),
        zoneId: stringValue(row, 'source_zone_id'),
      },
      type: enumValue(stringValue(row, 'zone_type'), Object.values(RestrictedZoneType)),
      validity: {
        from: dateValue(row, 'valid_from').toISOString(),
        until: nullableDateValue(row, 'valid_until')?.toISOString() ?? null,
      },
    };
  }
}
