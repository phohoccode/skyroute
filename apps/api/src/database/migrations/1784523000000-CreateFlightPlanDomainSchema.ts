import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateFlightPlanDomainSchema1784523000000 implements MigrationInterface {
  name = 'CreateFlightPlanDomainSchema1784523000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`flight_plans\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`owner_id\` BIGINT UNSIGNED NOT NULL,
        \`user_drone_id\` BIGINT UNSIGNED NOT NULL,
        \`battery_id\` BIGINT UNSIGNED NOT NULL,
        \`name\` VARCHAR(160) NOT NULL,
        \`status\` ENUM('DRAFT', 'ANALYZING', 'ANALYZED', 'ANALYSIS_FAILED', 'READY', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
        \`scheduled_at\` DATETIME(3) NOT NULL,
        \`reserve_percent\` DECIMAL(5,2) NOT NULL DEFAULT 20.00,
        \`archived_at\` DATETIME(3) NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_flight_plans_owner_id_status\` (\`owner_id\`, \`status\`),
        KEY \`idx_flight_plans_user_drone_id\` (\`user_drone_id\`),
        KEY \`idx_flight_plans_battery_id\` (\`battery_id\`),
        KEY \`idx_flight_plans_scheduled_at\` (\`scheduled_at\`),
        KEY \`idx_flight_plans_archived_at\` (\`archived_at\`),
        CONSTRAINT \`chk_flight_plans_name\` CHECK (CHAR_LENGTH(TRIM(\`name\`)) > 0),
        CONSTRAINT \`chk_flight_plans_reserve_percent\`
          CHECK (\`reserve_percent\` >= 0 AND \`reserve_percent\` <= 100),
        CONSTRAINT \`fk_flight_plans_owner_id\`
          FOREIGN KEY (\`owner_id\`) REFERENCES \`users\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`fk_flight_plans_user_drone_id\`
          FOREIGN KEY (\`user_drone_id\`) REFERENCES \`user_drones\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`fk_flight_plans_battery_id\`
          FOREIGN KEY (\`battery_id\`) REFERENCES \`batteries\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);

    await queryRunner.query(`
      CREATE TABLE \`waypoints\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`flight_plan_id\` BIGINT UNSIGNED NOT NULL,
        \`order\` INT UNSIGNED NOT NULL,
        \`geometry\` POINT SRID 4326 NOT NULL,
        \`altitude_meters\` DECIMAL(10,3) NOT NULL,
        \`speed_mps\` DECIMAL(10,3) NOT NULL,
        \`hover_seconds\` DECIMAL(10,2) NOT NULL,
        \`type\` ENUM('HOME', 'WAYPOINT') NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_waypoints_flight_plan_id_order\` (\`flight_plan_id\`, \`order\`),
        CONSTRAINT \`chk_waypoints_altitude_meters\` CHECK (\`altitude_meters\` >= 0),
        CONSTRAINT \`chk_waypoints_speed_mps\` CHECK (\`speed_mps\` > 0),
        CONSTRAINT \`chk_waypoints_hover_seconds\` CHECK (\`hover_seconds\` >= 0),
        CONSTRAINT \`fk_waypoints_flight_plan_id\`
          FOREIGN KEY (\`flight_plan_id\`) REFERENCES \`flight_plans\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE \`waypoints\`');
    await queryRunner.query('DROP TABLE \`flight_plans\`');
  }
}
