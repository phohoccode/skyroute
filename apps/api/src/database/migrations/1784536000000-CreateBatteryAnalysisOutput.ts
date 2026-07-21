import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBatteryAnalysisOutput1784536000000 implements MigrationInterface {
  name = 'CreateBatteryAnalysisOutput1784536000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        MODIFY COLUMN \`progress_stage\`
          ENUM('QUEUED', 'SNAPSHOT_VALIDATION', 'ROUTE_PREPARATION', 'RESTRICTED_ZONE_ANALYSIS', 'WEATHER_DATA_COLLECTION', 'WEATHER_EVALUATION', 'TERRAIN_DATA_COLLECTION', 'TERRAIN_EVALUATION', 'BATTERY_ESTIMATION', 'SEGMENT_PROCESSING', 'FINALIZING', 'COMPLETED', 'FAILED')
          NOT NULL DEFAULT 'QUEUED'
    `);
    await queryRunner.query(`
      CREATE TABLE \`analysis_battery_estimates\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`flight_analysis_id\` BIGINT UNSIGNED NOT NULL,
        \`status\` ENUM('AVAILABLE', 'UNAVAILABLE') NOT NULL,
        \`formula_version\` VARCHAR(80) NOT NULL,
        \`factor_config_version\` VARCHAR(80) NOT NULL,
        \`factor_config_hash\` CHAR(64) NOT NULL,
        \`distribution_strategy_version\` VARCHAR(100) NOT NULL,
        \`basis_type\` VARCHAR(40) NOT NULL,
        \`nominal_flight_time_seconds\` DECIMAL(14,6) NULL,
        \`usable_flight_time_seconds\` DECIMAL(14,6) NULL,
        \`nominal_capacity_milliamp_hours\` DECIMAL(14,6) NULL,
        \`usable_capacity_milliamp_hours\` DECIMAL(14,6) NULL,
        \`total_mission_seconds\` DECIMAL(14,6) NOT NULL,
        \`base_consumption_fraction\` DECIMAL(18,9) NULL,
        \`lower_consumption_fraction\` DECIMAL(18,9) NULL,
        \`expected_consumption_fraction\` DECIMAL(18,9) NULL,
        \`upper_consumption_fraction\` DECIMAL(18,9) NULL,
        \`lower_final_remaining_fraction\` DECIMAL(18,9) NULL,
        \`expected_final_remaining_fraction\` DECIMAL(18,9) NULL,
        \`upper_final_remaining_fraction\` DECIMAL(18,9) NULL,
        \`reserve_policy_version\` VARCHAR(80) NOT NULL,
        \`reserve_percent\` DECIMAL(5,2) NOT NULL,
        \`reserve_threshold_fraction\` DECIMAL(8,6) NOT NULL,
        \`expected_reserve_margin\` DECIMAL(18,9) NULL,
        \`upper_reserve_margin\` DECIMAL(18,9) NULL,
        \`expected_reserve_passes\` BOOLEAN NULL,
        \`upper_reserve_passes\` BOOLEAN NULL,
        \`first_breach_timeline_key\` CHAR(64) NULL,
        \`confidence_score\` TINYINT UNSIGNED NULL,
        \`confidence_level\` ENUM('HIGH', 'MEDIUM', 'LOW', 'UNAVAILABLE') NOT NULL,
        \`confidence_version\` VARCHAR(80) NOT NULL,
        \`factor_breakdown\` JSON NOT NULL,
        \`confidence_components\` JSON NOT NULL,
        \`confidence_reasons\` JSON NOT NULL,
        \`reason_codes\` JSON NOT NULL,
        \`assumptions\` JSON NOT NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_analysis_battery_estimates_flight_analysis_id\` (\`flight_analysis_id\`),
        CONSTRAINT \`chk_analysis_battery_estimates_reserve\` CHECK (\`reserve_percent\` BETWEEN 20 AND 25),
        CONSTRAINT \`fk_analysis_battery_estimates_flight_analysis_id\`
          FOREIGN KEY (\`flight_analysis_id\`) REFERENCES \`flight_analyses\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);
    await queryRunner.query(`
      CREATE TABLE \`analysis_battery_timeline_points\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`flight_analysis_id\` BIGINT UNSIGNED NOT NULL,
        \`timeline_key\` CHAR(64) NOT NULL,
        \`event_order\` INT UNSIGNED NOT NULL,
        \`event_type\` ENUM('MISSION_START', 'WAYPOINT_ARRIVAL', 'WAYPOINT_HOVER_COMPLETE', 'RETURN_HOME_START', 'RETURN_HOME_COMPLETE', 'MISSION_COMPLETE') NOT NULL,
        \`segment_index\` INT UNSIGNED NULL,
        \`segment_type\` ENUM('OUTBOUND', 'RETURN_HOME') NULL,
        \`waypoint_type\` ENUM('HOME', 'WAYPOINT') NULL,
        \`waypoint_order\` INT UNSIGNED NULL,
        \`cumulative_elapsed_seconds\` DECIMAL(14,6) NOT NULL,
        \`cumulative_distance_meters\` DECIMAL(14,6) NOT NULL,
        \`lower_cumulative_consumption_fraction\` DECIMAL(18,9) NOT NULL,
        \`expected_cumulative_consumption_fraction\` DECIMAL(18,9) NOT NULL,
        \`upper_cumulative_consumption_fraction\` DECIMAL(18,9) NOT NULL,
        \`lower_remaining_fraction\` DECIMAL(18,9) NOT NULL,
        \`expected_remaining_fraction\` DECIMAL(18,9) NOT NULL,
        \`upper_remaining_fraction\` DECIMAL(18,9) NOT NULL,
        \`lower_remaining_milliamp_hours\` DECIMAL(18,6) NULL,
        \`expected_remaining_milliamp_hours\` DECIMAL(18,6) NULL,
        \`upper_remaining_milliamp_hours\` DECIMAL(18,6) NULL,
        \`latitude\` DECIMAL(10,7) NULL,
        \`longitude\` DECIMAL(10,7) NULL,
        \`location\` POINT SRID 4326 NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_analysis_battery_timeline_analysis_key\` (\`flight_analysis_id\`, \`timeline_key\`),
        UNIQUE KEY \`uq_analysis_battery_timeline_analysis_order\` (\`flight_analysis_id\`, \`event_order\`),
        KEY \`idx_analysis_battery_timeline_analysis_elapsed\` (\`flight_analysis_id\`, \`cumulative_elapsed_seconds\`),
        CONSTRAINT \`chk_analysis_battery_timeline_distances\` CHECK (\`cumulative_elapsed_seconds\` >= 0 AND \`cumulative_distance_meters\` >= 0),
        CONSTRAINT \`fk_analysis_battery_timeline_flight_analysis_id\`
          FOREIGN KEY (\`flight_analysis_id\`) REFERENCES \`flight_analyses\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `analysis_battery_timeline_points`');
    await queryRunner.query('DROP TABLE `analysis_battery_estimates`');
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        MODIFY COLUMN \`progress_stage\`
          ENUM('QUEUED', 'SNAPSHOT_VALIDATION', 'ROUTE_PREPARATION', 'RESTRICTED_ZONE_ANALYSIS', 'WEATHER_DATA_COLLECTION', 'WEATHER_EVALUATION', 'TERRAIN_DATA_COLLECTION', 'TERRAIN_EVALUATION', 'SEGMENT_PROCESSING', 'FINALIZING', 'COMPLETED', 'FAILED')
          NOT NULL DEFAULT 'QUEUED'
    `);
  }
}
