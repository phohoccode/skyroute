import type { EntityManager } from 'typeorm';

import type { WaypointInputDto } from './dto/flight-plan.dto';
import type { WaypointResponse } from './dto/flight-plan.response';
import type { StoredWaypointSpeed } from './drone-speed-limit.service';
import { WaypointType } from './entities/flight-plan.enums';
import {
  fromWaypointPointWkt,
  toWaypointPointWkt,
  WAYPOINT_GEOMETRY_FROM_WKT_SQL,
} from './waypoint-location';
import { ROUTE_GEOMETRY_FROM_WKT_SQL, toRouteLineStringWkt } from './route-geometry';

type WaypointRow = Readonly<Record<string, unknown>>;

function asRows(value: unknown): readonly WaypointRow[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'object' && item !== null)) {
    throw new Error('Expected waypoint query rows');
  }

  return value as readonly WaypointRow[];
}

function getString(row: WaypointRow, key: string): string {
  const value = row[key];

  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new Error(`Expected waypoint ${key}`);
  }

  return String(value);
}

function getNumber(row: WaypointRow, key: string): number {
  const value = Number(row[key]);

  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Expected waypoint ${key}`);
  }

  return value;
}

function getFiniteNumber(row: WaypointRow, key: string): number {
  const value = Number(row[key]);

  if (!Number.isFinite(value)) {
    throw new Error(`Expected waypoint ${key}`);
  }

  return value;
}

function getWaypointType(row: WaypointRow): WaypointType {
  const value = row.type;

  if (value !== WaypointType.HOME && value !== WaypointType.WAYPOINT) {
    throw new Error('Expected waypoint type');
  }

  return value;
}

function formatDecimal(value: number, scale: number): string {
  return value.toFixed(scale);
}

export class FlightPlanWaypointStore {
  public async listSpeeds(
    manager: EntityManager,
    flightPlanId: string,
  ): Promise<readonly StoredWaypointSpeed[]> {
    const rows = asRows(
      (await manager.query(
        `SELECT \`order\`, \`speed_mps\`
           FROM \`waypoints\`
          WHERE \`flight_plan_id\` = ?
          ORDER BY \`order\` ASC, \`id\` ASC`,
        [flightPlanId],
      )) as unknown,
    );

    return rows.map((row) => ({
      order: getNumber(row, 'order'),
      speedMps: getFiniteNumber(row, 'speed_mps'),
    }));
  }

  public async list(
    manager: EntityManager,
    flightPlanId: string,
  ): Promise<readonly WaypointResponse[]> {
    const rows = asRows(
      (await manager.query(
        `SELECT \`id\`, \`order\`, \`altitude_meters\`, \`speed_mps\`, \`hover_seconds\`, \`type\`,
                ST_AsText(\`geometry\`, 'axis-order=long-lat') AS \`geometry_wkt\`
           FROM \`waypoints\`
          WHERE \`flight_plan_id\` = ?
          ORDER BY \`order\` ASC, \`id\` ASC`,
        [flightPlanId],
      )) as unknown,
    );

    return rows.map((row) => {
      const location = fromWaypointPointWkt(getString(row, 'geometry_wkt'));

      return {
        id: getString(row, 'id'),
        order: getNumber(row, 'order'),
        latitude: location.latitude,
        longitude: location.longitude,
        altitudeMeters: getString(row, 'altitude_meters'),
        speedMps: getString(row, 'speed_mps'),
        hoverSeconds: getString(row, 'hover_seconds'),
        type: getWaypointType(row),
      };
    });
  }

  public async replace(
    manager: EntityManager,
    flightPlanId: string,
    waypoints: readonly WaypointInputDto[],
  ): Promise<void> {
    await manager.query('DELETE FROM `waypoints` WHERE `flight_plan_id` = ?', [flightPlanId]);

    for (const waypoint of waypoints) {
      await manager.query(
        `INSERT INTO \`waypoints\`
          (\`flight_plan_id\`, \`order\`, \`geometry\`, \`altitude_meters\`, \`speed_mps\`, \`hover_seconds\`, \`type\`)
         VALUES (?, ?, ${WAYPOINT_GEOMETRY_FROM_WKT_SQL}, ?, ?, ?, ?)`,
        [
          flightPlanId,
          waypoint.order,
          toWaypointPointWkt(waypoint),
          formatDecimal(waypoint.altitudeMeters, 3),
          formatDecimal(waypoint.speedMps, 3),
          formatDecimal(waypoint.hoverSeconds, 2),
          waypoint.type,
        ],
      );
    }

    await this.syncRouteGeometry(manager, flightPlanId, waypoints);
  }

  public async clone(
    manager: EntityManager,
    sourceFlightPlanId: string,
    targetFlightPlanId: string,
  ): Promise<void> {
    await manager.query(
      `INSERT INTO \`waypoints\`
        (\`flight_plan_id\`, \`order\`, \`geometry\`, \`altitude_meters\`, \`speed_mps\`, \`hover_seconds\`, \`type\`)
       SELECT ?, \`order\`, \`geometry\`, \`altitude_meters\`, \`speed_mps\`, \`hover_seconds\`, \`type\`
         FROM \`waypoints\`
        WHERE \`flight_plan_id\` = ?
        ORDER BY \`order\` ASC, \`id\` ASC`,
      [targetFlightPlanId, sourceFlightPlanId],
    );
    await this.syncRouteGeometry(
      manager,
      targetFlightPlanId,
      await this.list(manager, targetFlightPlanId),
    );
  }

  private async syncRouteGeometry(
    manager: EntityManager,
    flightPlanId: string,
    waypoints: readonly Readonly<{
      latitude: number;
      longitude: number;
      order: number;
      type: WaypointType;
    }>[],
  ): Promise<void> {
    const isCompleteRoute =
      waypoints.length >= 2 &&
      waypoints[0]?.order === 0 &&
      waypoints[0]?.type === WaypointType.HOME &&
      waypoints.every(
        (waypoint, index) =>
          waypoint.order === index &&
          (index === 0
            ? waypoint.type === WaypointType.HOME
            : waypoint.type === WaypointType.WAYPOINT),
      );
    const geometry = !isCompleteRoute
      ? null
      : toRouteLineStringWkt(
          waypoints.map((waypoint) => ({
            latitude: waypoint.latitude,
            longitude: waypoint.longitude,
          })),
        );

    if (geometry === null) {
      await manager.query('UPDATE `flight_plans` SET `route_geometry` = NULL WHERE `id` = ?', [
        flightPlanId,
      ]);
      return;
    }

    await manager.query(
      `UPDATE \`flight_plans\`
          SET \`route_geometry\` = ${ROUTE_GEOMETRY_FROM_WKT_SQL}
        WHERE \`id\` = ?`,
      [geometry, flightPlanId],
    );
  }
}
