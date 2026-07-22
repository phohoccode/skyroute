import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import type { AnalysisSegment } from '@api/modules/analyses/entities/analysis-segment.entity';
import { toAnalysisSegmentLineStringWkt } from '@api/modules/analyses/analysis-segment-geometry';

import {
  RESTRICTED_ZONE_AXIS_ORDER,
  RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL,
} from './restricted-zone-geometry';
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
            'WHERE z.`status` = ?',
            '  AND z.`archived_at` IS NULL',
            '  AND z.`valid_from` <= ?',
            '  AND (z.`valid_until` IS NULL OR ? < z.`valid_until`)',
            `  AND MBRIntersects(z.\`geometry\`, ${RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL})`,
            'ORDER BY z.`source_name`, z.`source_zone_id`, z.`source_version`, z.`id`',
          ].join(' '),
          [
            segmentWkt,
            segmentWkt,
            segmentWkt,
            segmentWkt,
            RestrictedZoneStatus.ACTIVE,
            scheduledAt,
            scheduledAt,
            RestrictedZoneStatus.ACTIVE,
            scheduledAt,
            scheduledAt,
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
}
