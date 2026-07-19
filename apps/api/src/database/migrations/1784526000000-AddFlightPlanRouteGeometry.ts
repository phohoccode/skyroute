import type { MigrationInterface, QueryRunner } from 'typeorm';

import {
  ROUTE_GEOMETRY_FROM_WKT_SQL,
  toRouteLineStringWkt,
} from '../../modules/flight-plans/route-geometry';
import { fromWaypointPointWkt } from '../../modules/flight-plans/waypoint-location';

type ExistingWaypointRow = Readonly<Record<string, unknown>>;

function getString(row: ExistingWaypointRow, key: string): string {
  const value = row[key];

  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new Error(`Expected ${key} while backfilling route geometry`);
  }

  return String(value);
}

function getOrder(row: ExistingWaypointRow): number {
  const value = Number(row.order);

  if (!Number.isInteger(value) || value < 0) {
    throw new Error('Expected a non-negative waypoint order while backfilling route geometry');
  }

  return value;
}

export class AddFlightPlanRouteGeometry1784526000000 implements MigrationInterface {
  name = 'AddFlightPlanRouteGeometry1784526000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `flight_plans` ADD COLUMN `route_geometry` LINESTRING SRID 4326 NULL AFTER `route_version`',
    );

    const rows = (await queryRunner.query(
      `SELECT \`flight_plan_id\`, \`order\`, \`type\`,
              ST_AsText(\`geometry\`, 'axis-order=long-lat') AS \`geometry_wkt\`
         FROM \`waypoints\`
        ORDER BY \`flight_plan_id\` ASC, \`order\` ASC, \`id\` ASC`,
    )) as readonly ExistingWaypointRow[];
    const plans = new Map<string, ExistingWaypointRow[]>();

    for (const row of rows) {
      const planId = getString(row, 'flight_plan_id');
      const planWaypoints = plans.get(planId) ?? [];
      planWaypoints.push(row);
      plans.set(planId, planWaypoints);
    }

    for (const [planId, waypoints] of plans) {
      const ordered = [...waypoints].toSorted((left, right) => getOrder(left) - getOrder(right));
      const validRoute =
        ordered.length >= 2 &&
        ordered[0]?.type === 'HOME' &&
        getOrder(ordered[0]) === 0 &&
        ordered.every(
          (waypoint, index) =>
            getOrder(waypoint) === index &&
            (index === 0 ? waypoint.type === 'HOME' : waypoint.type === 'WAYPOINT'),
        );

      if (!validRoute) continue;

      const geometry = toRouteLineStringWkt(
        ordered.map((waypoint) => fromWaypointPointWkt(getString(waypoint, 'geometry_wkt'))),
      );
      await queryRunner.query(
        `UPDATE \`flight_plans\`
            SET \`route_geometry\` = ${ROUTE_GEOMETRY_FROM_WKT_SQL}
          WHERE \`id\` = ?`,
        [geometry, planId],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE `flight_plans` DROP COLUMN `route_geometry`');
  }
}
