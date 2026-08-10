import type { MigrationInterface, QueryRunner } from 'typeorm';

import { fromWaypointPointWkt } from '../../modules/flight-plans/waypoint-location';
import { calculateTemplateRouteSummary } from '../../modules/flight-plan-templates/template-route-summary';

type DiscoveryWaypointRow = Readonly<{
  geometry_wkt: string;
  hover_seconds: string;
  order: number;
  speed_mps: string;
  version_id: string;
}>;

function discoveryRows(value: unknown): readonly DiscoveryWaypointRow[] {
  if (!Array.isArray(value)) throw new Error('Expected template discovery waypoint rows');
  return value as readonly DiscoveryWaypointRow[];
}

export class AddFlightPlanTemplateDiscovery1784555000000 implements MigrationInterface {
  public readonly name = 'AddFlightPlanTemplateDiscovery1784555000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_templates\`
        ADD COLUMN \`category\` ENUM('SCENIC','COASTAL','MOUNTAIN','URBAN','OTHER') NOT NULL DEFAULT 'OTHER' AFTER \`description\`,
        ADD COLUMN \`location_label\` VARCHAR(255) NULL AFTER \`category\`,
        ADD COLUMN \`locality\` VARCHAR(120) NULL AFTER \`location_label\`,
        ADD COLUMN \`region\` VARCHAR(120) NULL AFTER \`locality\`,
        ADD KEY \`idx_flight_plan_templates_public_status_published_id\`
          (\`status\`, \`deleted_at\`, \`published_at\`, \`id\`),
        ADD KEY \`idx_flight_plan_templates_public_category_published_id\`
          (\`status\`, \`category\`, \`deleted_at\`, \`published_at\`, \`id\`),
        DROP INDEX \`idx_flight_plan_templates_public_status_updated_id\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`flight_plan_template_versions\`
        ADD COLUMN \`route_distance_meters\` DECIMAL(14,3) NULL AFTER \`reserve_percent\`,
        ADD COLUMN \`route_duration_seconds\` DECIMAL(14,3) NULL AFTER \`route_distance_meters\`,
        ADD COLUMN \`waypoint_count\` INT UNSIGNED NULL AFTER \`route_duration_seconds\`,
        ADD COLUMN \`centroid_latitude\` DECIMAL(10,7) NULL AFTER \`waypoint_count\`,
        ADD COLUMN \`centroid_longitude\` DECIMAL(11,7) NULL AFTER \`centroid_latitude\`,
        ADD COLUMN \`route_bounds\` JSON NULL AFTER \`centroid_longitude\`
    `);

    const rows = discoveryRows(
      await queryRunner.query(`
        SELECT v.\`id\` AS \`version_id\`, w.\`order\`, w.\`speed_mps\`, w.\`hover_seconds\`,
               ST_AsText(w.\`geometry\`, 'axis-order=long-lat') AS \`geometry_wkt\`
          FROM \`flight_plan_template_versions\` v
          JOIN \`flight_plan_template_version_waypoints\` w ON w.\`version_id\` = v.\`id\`
         ORDER BY v.\`id\` ASC, w.\`order\` ASC, w.\`id\` ASC
      `),
    );
    const grouped = new Map<string, DiscoveryWaypointRow[]>();
    for (const row of rows) {
      const group = grouped.get(String(row.version_id)) ?? [];
      group.push(row);
      grouped.set(String(row.version_id), group);
    }
    for (const [versionId, waypoints] of grouped) {
      const summary = calculateTemplateRouteSummary(
        waypoints.map((waypoint) => ({
          ...fromWaypointPointWkt(String(waypoint.geometry_wkt)),
          hoverSeconds: waypoint.hover_seconds,
          speedMps: waypoint.speed_mps,
        })),
      );
      await queryRunner.query(
        `UPDATE \`flight_plan_template_versions\`
            SET \`route_distance_meters\` = ?, \`route_duration_seconds\` = ?,
                \`waypoint_count\` = ?, \`centroid_latitude\` = ?,
                \`centroid_longitude\` = ?, \`route_bounds\` = ?
          WHERE \`id\` = ?`,
        [
          summary.routeDistanceMeters.toFixed(3),
          summary.routeDurationSeconds.toFixed(3),
          summary.waypointCount,
          summary.centroidLatitude.toFixed(7),
          summary.centroidLongitude.toFixed(7),
          JSON.stringify(summary.routeBounds),
          versionId,
        ],
      );
    }

    const missing = (await queryRunner.query(
      `SELECT COUNT(*) AS \`count\` FROM \`flight_plan_template_versions\`
        WHERE \`route_distance_meters\` IS NULL OR \`route_duration_seconds\` IS NULL
           OR \`waypoint_count\` IS NULL OR \`centroid_latitude\` IS NULL
           OR \`centroid_longitude\` IS NULL OR \`route_bounds\` IS NULL`,
    )) as readonly Readonly<{ count: string | number }>[];
    if (Number(missing[0]?.count ?? 0) > 0) {
      throw new Error('Cannot backfill discovery summary for an incomplete template version');
    }

    await queryRunner.query(`
      ALTER TABLE \`flight_plan_template_versions\`
        MODIFY COLUMN \`route_distance_meters\` DECIMAL(14,3) NOT NULL,
        MODIFY COLUMN \`route_duration_seconds\` DECIMAL(14,3) NOT NULL,
        MODIFY COLUMN \`waypoint_count\` INT UNSIGNED NOT NULL,
        MODIFY COLUMN \`centroid_latitude\` DECIMAL(10,7) NOT NULL,
        MODIFY COLUMN \`centroid_longitude\` DECIMAL(11,7) NOT NULL,
        MODIFY COLUMN \`route_bounds\` JSON NOT NULL,
        ADD CONSTRAINT \`chk_template_versions_distance_non_negative\`
          CHECK (\`route_distance_meters\` >= 0),
        ADD CONSTRAINT \`chk_template_versions_duration_non_negative\`
          CHECK (\`route_duration_seconds\` >= 0),
        ADD CONSTRAINT \`chk_template_versions_waypoint_count\` CHECK (\`waypoint_count\` >= 2),
        ADD KEY \`idx_flight_plan_template_versions_distance\` (\`route_distance_meters\`),
        ADD KEY \`idx_flight_plan_template_versions_duration\` (\`route_duration_seconds\`)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_template_versions\`
        DROP INDEX \`idx_flight_plan_template_versions_duration\`,
        DROP INDEX \`idx_flight_plan_template_versions_distance\`,
        DROP CHECK \`chk_template_versions_waypoint_count\`,
        DROP CHECK \`chk_template_versions_duration_non_negative\`,
        DROP CHECK \`chk_template_versions_distance_non_negative\`,
        DROP COLUMN \`route_bounds\`,
        DROP COLUMN \`centroid_longitude\`,
        DROP COLUMN \`centroid_latitude\`,
        DROP COLUMN \`waypoint_count\`,
        DROP COLUMN \`route_duration_seconds\`,
        DROP COLUMN \`route_distance_meters\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_templates\`
        ADD KEY \`idx_flight_plan_templates_public_status_updated_id\`
          (\`status\`, \`deleted_at\`, \`updated_at\`, \`id\`),
        DROP INDEX \`idx_flight_plan_templates_public_category_published_id\`,
        DROP INDEX \`idx_flight_plan_templates_public_status_published_id\`,
        DROP COLUMN \`region\`,
        DROP COLUMN \`locality\`,
        DROP COLUMN \`location_label\`,
        DROP COLUMN \`category\`
    `);
  }
}
