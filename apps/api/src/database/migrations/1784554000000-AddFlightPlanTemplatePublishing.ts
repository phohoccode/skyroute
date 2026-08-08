import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddFlightPlanTemplatePublishing1784554000000 implements MigrationInterface {
  name = 'AddFlightPlanTemplatePublishing1784554000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_templates\`
        ADD COLUMN \`status\` ENUM('DRAFT', 'PUBLISHED', 'HIDDEN', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT' AFTER \`description\`,
        ADD COLUMN \`current_version_id\` BIGINT UNSIGNED NULL AFTER \`status\`,
        ADD COLUMN \`published_at\` DATETIME(3) NULL AFTER \`current_version_id\`,
        ADD COLUMN \`archived_at\` DATETIME(3) NULL AFTER \`published_at\`,
        ADD KEY \`idx_flight_plan_templates_public_status_updated_id\`
          (\`status\`, \`deleted_at\`, \`updated_at\`, \`id\`)
    `);

    await queryRunner.query(`
      CREATE TABLE \`flight_plan_template_versions\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`template_id\` BIGINT UNSIGNED NOT NULL,
        \`version_number\` INT UNSIGNED NOT NULL,
        \`reserve_percent\` DECIMAL(5,2) NOT NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_flight_plan_template_versions_template_number\`
          (\`template_id\`, \`version_number\`),
        UNIQUE KEY \`uq_flight_plan_template_versions_id_template\` (\`id\`, \`template_id\`),
        CONSTRAINT \`chk_flight_plan_template_versions_reserve_percent\`
          CHECK (\`reserve_percent\` >= 0 AND \`reserve_percent\` <= 100),
        CONSTRAINT \`fk_flight_plan_template_versions_template_id\`
          FOREIGN KEY (\`template_id\`) REFERENCES \`flight_plan_templates\` (\`id\`)
          ON DELETE CASCADE ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);

    await queryRunner.query(`
      CREATE TABLE \`flight_plan_template_version_waypoints\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`version_id\` BIGINT UNSIGNED NOT NULL,
        \`order\` INT UNSIGNED NOT NULL,
        \`geometry\` POINT SRID 4326 NOT NULL,
        \`altitude_meters\` DECIMAL(10,3) NOT NULL,
        \`speed_mps\` DECIMAL(10,3) NOT NULL,
        \`hover_seconds\` DECIMAL(10,2) NOT NULL,
        \`type\` ENUM('HOME', 'WAYPOINT') NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_flight_plan_template_version_waypoints_version_order\`
          (\`version_id\`, \`order\`),
        CONSTRAINT \`chk_template_version_waypoints_home_type_order\`
          CHECK ((\`order\` = 0 AND \`type\` = 'HOME') OR (\`order\` > 0 AND \`type\` = 'WAYPOINT')),
        CONSTRAINT \`chk_template_version_waypoints_altitude\`
          CHECK (\`altitude_meters\` >= 0 AND \`altitude_meters\` <= 10000),
        CONSTRAINT \`chk_template_version_waypoints_speed\`
          CHECK (\`speed_mps\` > 0 AND \`speed_mps\` <= 200),
        CONSTRAINT \`chk_template_version_waypoints_hover\`
          CHECK (\`hover_seconds\` >= 0 AND \`hover_seconds\` <= 86400),
        CONSTRAINT \`fk_template_version_waypoints_version_id\`
          FOREIGN KEY (\`version_id\`) REFERENCES \`flight_plan_template_versions\` (\`id\`)
          ON DELETE CASCADE ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);

    await queryRunner.query(`
      INSERT INTO \`flight_plan_template_versions\`
        (\`template_id\`, \`version_number\`, \`reserve_percent\`, \`created_at\`)
      SELECT \`id\`, 1, \`reserve_percent\`, \`created_at\`
        FROM \`flight_plan_templates\`
    `);
    await queryRunner.query(`
      INSERT INTO \`flight_plan_template_version_waypoints\`
        (\`version_id\`, \`order\`, \`geometry\`, \`altitude_meters\`, \`speed_mps\`, \`hover_seconds\`, \`type\`)
      SELECT version.\`id\`, waypoint.\`order\`, waypoint.\`geometry\`, waypoint.\`altitude_meters\`,
             waypoint.\`speed_mps\`, waypoint.\`hover_seconds\`, waypoint.\`type\`
        FROM \`flight_plan_template_waypoints\` waypoint
        JOIN \`flight_plan_template_versions\` version
          ON version.\`template_id\` = waypoint.\`template_id\` AND version.\`version_number\` = 1
    `);
    await queryRunner.query(`
      UPDATE \`flight_plan_templates\` template
      JOIN \`flight_plan_template_versions\` version
        ON version.\`template_id\` = template.\`id\` AND version.\`version_number\` = 1
         SET template.\`current_version_id\` = version.\`id\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_templates\`
        ADD KEY \`idx_flight_plan_templates_current_version_template\`
          (\`current_version_id\`, \`id\`),
        ADD CONSTRAINT \`fk_flight_plan_templates_current_version\`
          FOREIGN KEY (\`current_version_id\`, \`id\`)
          REFERENCES \`flight_plan_template_versions\` (\`id\`, \`template_id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        DROP COLUMN \`reserve_percent\`
    `);
    await queryRunner.query('DROP TABLE `flight_plan_template_waypoints`');

    await queryRunner.query(`
      ALTER TABLE \`flight_plans\`
        ADD COLUMN \`source_template_version_id\` BIGINT UNSIGNED NULL AFTER \`source_template_id\`,
        ADD KEY \`idx_flight_plans_source_template_version_id\` (\`source_template_version_id\`),
        ADD CONSTRAINT \`fk_flight_plans_source_template_version_id\`
          FOREIGN KEY (\`source_template_version_id\`)
          REFERENCES \`flight_plan_template_versions\` (\`id\`)
          ON DELETE SET NULL ON UPDATE RESTRICT
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_plans\`
        DROP FOREIGN KEY \`fk_flight_plans_source_template_version_id\`,
        DROP INDEX \`idx_flight_plans_source_template_version_id\`,
        DROP COLUMN \`source_template_version_id\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_templates\`
        ADD COLUMN \`reserve_percent\` DECIMAL(5,2) NULL AFTER \`description\`
    `);
    await queryRunner.query(`
      UPDATE \`flight_plan_templates\` template
      JOIN \`flight_plan_template_versions\` version
        ON version.\`id\` = template.\`current_version_id\`
         SET template.\`reserve_percent\` = version.\`reserve_percent\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_templates\`
        MODIFY COLUMN \`reserve_percent\` DECIMAL(5,2) NOT NULL DEFAULT 20.00
    `);
    await queryRunner.query(`
      CREATE TABLE \`flight_plan_template_waypoints\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`template_id\` BIGINT UNSIGNED NOT NULL,
        \`order\` INT UNSIGNED NOT NULL,
        \`geometry\` POINT SRID 4326 NOT NULL,
        \`altitude_meters\` DECIMAL(10,3) NOT NULL,
        \`speed_mps\` DECIMAL(10,3) NOT NULL,
        \`hover_seconds\` DECIMAL(10,2) NOT NULL,
        \`type\` ENUM('HOME', 'WAYPOINT') NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_flight_plan_template_waypoints_template_order\` (\`template_id\`, \`order\`),
        CONSTRAINT \`chk_flight_plan_template_waypoints_home_type_order\`
          CHECK ((\`order\` = 0 AND \`type\` = 'HOME') OR (\`order\` > 0 AND \`type\` = 'WAYPOINT')),
        CONSTRAINT \`chk_flight_plan_template_waypoints_altitude\`
          CHECK (\`altitude_meters\` >= 0 AND \`altitude_meters\` <= 10000),
        CONSTRAINT \`chk_flight_plan_template_waypoints_speed\`
          CHECK (\`speed_mps\` > 0 AND \`speed_mps\` <= 200),
        CONSTRAINT \`chk_flight_plan_template_waypoints_hover\`
          CHECK (\`hover_seconds\` >= 0 AND \`hover_seconds\` <= 86400),
        CONSTRAINT \`fk_flight_plan_template_waypoints_template_id\`
          FOREIGN KEY (\`template_id\`) REFERENCES \`flight_plan_templates\` (\`id\`)
          ON DELETE CASCADE ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);
    await queryRunner.query(`
      INSERT INTO \`flight_plan_template_waypoints\`
        (\`template_id\`, \`order\`, \`geometry\`, \`altitude_meters\`, \`speed_mps\`, \`hover_seconds\`, \`type\`)
      SELECT template.\`id\`, waypoint.\`order\`, waypoint.\`geometry\`, waypoint.\`altitude_meters\`,
             waypoint.\`speed_mps\`, waypoint.\`hover_seconds\`, waypoint.\`type\`
        FROM \`flight_plan_templates\` template
        JOIN \`flight_plan_template_version_waypoints\` waypoint
          ON waypoint.\`version_id\` = template.\`current_version_id\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_templates\`
        DROP FOREIGN KEY \`fk_flight_plan_templates_current_version\`,
        DROP INDEX \`idx_flight_plan_templates_current_version_template\`,
        DROP INDEX \`idx_flight_plan_templates_public_status_updated_id\`,
        DROP COLUMN \`archived_at\`,
        DROP COLUMN \`published_at\`,
        DROP COLUMN \`current_version_id\`,
        DROP COLUMN \`status\`
    `);
    await queryRunner.query('DROP TABLE `flight_plan_template_version_waypoints`');
    await queryRunner.query('DROP TABLE `flight_plan_template_versions`');
  }
}
