import type { EntityManager } from 'typeorm';

import type { WaypointInputDto } from '@api/modules/flight-plans/dto/flight-plan.dto';
import { WaypointType } from '@api/modules/flight-plans/entities/flight-plan.enums';
import {
  fromWaypointPointWkt,
  toWaypointPointWkt,
  WAYPOINT_GEOMETRY_FROM_WKT_SQL,
} from '@api/modules/flight-plans/waypoint-location';

import type { FlightPlanTemplateWaypointResponse } from './dto/flight-plan-template.response';
import { FlightPlanTemplatePoiType } from './entities/flight-plan-template.enums';

type WaypointRow = Readonly<Record<string, unknown>>;

function rows(value: unknown): readonly WaypointRow[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'object' && item !== null)) {
    throw new Error('Expected template waypoint query rows');
  }
  return value as readonly WaypointRow[];
}

function stringValue(row: WaypointRow, key: string): string {
  const value = row[key];
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new Error(`Expected template waypoint ${key}`);
  }
  return String(value);
}

function numberValue(row: WaypointRow, key: string): number {
  const value = Number(row[key]);
  if (!Number.isFinite(value)) throw new Error(`Expected template waypoint ${key}`);
  return value;
}

function nullableStringValue(row: WaypointRow, key: string): string | null {
  return row[key] === null ? null : stringValue(row, key);
}

function poiType(row: WaypointRow): FlightPlanTemplatePoiType | null {
  if (row.poi_type === null) return null;
  if (
    row.poi_type === FlightPlanTemplatePoiType.VIDEO ||
    row.poi_type === FlightPlanTemplatePoiType.PHOTO ||
    row.poi_type === FlightPlanTemplatePoiType.SCENIC
  ) {
    return row.poi_type;
  }
  throw new Error('Expected template waypoint POI type');
}

function waypointType(row: WaypointRow): WaypointType {
  if (row.type === WaypointType.HOME || row.type === WaypointType.WAYPOINT) return row.type;
  throw new Error('Expected template waypoint type');
}

export class FlightPlanTemplateWaypointStore {
  public async list(
    manager: EntityManager,
    versionId: string,
  ): Promise<readonly FlightPlanTemplateWaypointResponse[]> {
    const result = rows(
      (await manager.query(
        `SELECT \`id\`, \`order\`, \`altitude_meters\`, \`speed_mps\`, \`hover_seconds\`, \`type\`,
                \`poi_type\`, \`poi_title\`, \`poi_description\`,
                ST_AsText(\`geometry\`, 'axis-order=long-lat') AS \`geometry_wkt\`
           FROM \`flight_plan_template_version_waypoints\`
          WHERE \`version_id\` = ?
          ORDER BY \`order\` ASC, \`id\` ASC`,
        [versionId],
      )) as unknown,
    );

    return result.map((row) => {
      const location = fromWaypointPointWkt(stringValue(row, 'geometry_wkt'));
      const type = poiType(row);
      return {
        id: stringValue(row, 'id'),
        order: numberValue(row, 'order'),
        latitude: location.latitude,
        longitude: location.longitude,
        altitudeMeters: stringValue(row, 'altitude_meters'),
        speedMps: stringValue(row, 'speed_mps'),
        hoverSeconds: stringValue(row, 'hover_seconds'),
        type: waypointType(row),
        poi:
          type === null
            ? null
            : {
                description: nullableStringValue(row, 'poi_description'),
                title: stringValue(row, 'poi_title'),
                type,
              },
      };
    });
  }

  public async replace(
    manager: EntityManager,
    versionId: string,
    waypoints: readonly WaypointInputDto[],
  ): Promise<void> {
    await manager.query(
      'DELETE FROM `flight_plan_template_version_waypoints` WHERE `version_id` = ?',
      [versionId],
    );
    for (const waypoint of waypoints) {
      await manager.query(
        `INSERT INTO \`flight_plan_template_version_waypoints\`
          (\`version_id\`, \`order\`, \`geometry\`, \`altitude_meters\`, \`speed_mps\`, \`hover_seconds\`, \`type\`)
         VALUES (?, ?, ${WAYPOINT_GEOMETRY_FROM_WKT_SQL}, ?, ?, ?, ?)`,
        [
          versionId,
          waypoint.order,
          toWaypointPointWkt(waypoint),
          waypoint.altitudeMeters.toFixed(3),
          waypoint.speedMps.toFixed(3),
          waypoint.hoverSeconds.toFixed(2),
          waypoint.type,
        ],
      );
    }
  }
}
