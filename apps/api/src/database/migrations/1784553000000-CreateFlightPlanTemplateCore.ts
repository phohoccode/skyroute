import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateFlightPlanTemplateCore1784553000000 implements MigrationInterface {
  name = 'CreateFlightPlanTemplateCore1784553000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`flight_plan_templates\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`owner_id\` BIGINT UNSIGNED NOT NULL,
        \`source_flight_plan_id\` BIGINT UNSIGNED NULL,
        \`name\` VARCHAR(160) NOT NULL,
        \`description\` VARCHAR(1000) NULL,
        \`reserve_percent\` DECIMAL(5,2) NOT NULL DEFAULT 20.00,
        \`deleted_at\` DATETIME(3) NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_flight_plan_templates_owner_deleted_updated_id\`
          (\`owner_id\`, \`deleted_at\`, \`updated_at\`, \`id\`),
        KEY \`idx_flight_plan_templates_source_flight_plan_id\` (\`source_flight_plan_id\`),
        CONSTRAINT \`chk_flight_plan_templates_name\`
          CHECK (CHAR_LENGTH(TRIM(\`name\`)) > 0),
        CONSTRAINT \`chk_flight_plan_templates_description\`
          CHECK (\`description\` IS NULL OR CHAR_LENGTH(\`description\`) <= 1000),
        CONSTRAINT \`chk_flight_plan_templates_reserve_percent\`
          CHECK (\`reserve_percent\` >= 0 AND \`reserve_percent\` <= 100),
        CONSTRAINT \`fk_flight_plan_templates_owner_id\`
          FOREIGN KEY (\`owner_id\`) REFERENCES \`users\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`fk_flight_plan_templates_source_flight_plan_id\`
          FOREIGN KEY (\`source_flight_plan_id\`) REFERENCES \`flight_plans\` (\`id\`)
          ON DELETE SET NULL ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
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
        UNIQUE KEY \`uq_flight_plan_template_waypoints_template_order\`
          (\`template_id\`, \`order\`),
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
      ALTER TABLE \`flight_plans\`
        ADD COLUMN \`source_template_id\` BIGINT UNSIGNED NULL AFTER \`battery_id\`,
        ADD KEY \`idx_flight_plans_source_template_id\` (\`source_template_id\`),
        ADD CONSTRAINT \`fk_flight_plans_source_template_id\`
          FOREIGN KEY (\`source_template_id\`) REFERENCES \`flight_plan_templates\` (\`id\`)
          ON DELETE SET NULL ON UPDATE RESTRICT
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_plans\`
        DROP FOREIGN KEY \`fk_flight_plans_source_template_id\`,
        DROP INDEX \`idx_flight_plans_source_template_id\`,
        DROP COLUMN \`source_template_id\`
    `);
    await queryRunner.query('DROP TABLE `flight_plan_template_waypoints`');
    await queryRunner.query('DROP TABLE `flight_plan_templates`');
  }
}
