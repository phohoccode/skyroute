import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAnalysisFoundationSchema1784527000000 implements MigrationInterface {
  name = 'CreateAnalysisFoundationSchema1784527000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`flight_analyses\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`flight_plan_id\` BIGINT UNSIGNED NOT NULL,
        \`status\` ENUM('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'QUEUED',
        \`route_version\` INT UNSIGNED NOT NULL,
        \`input_hash\` CHAR(64) NOT NULL,
        \`rule_version\` VARCHAR(80) NOT NULL,
        \`route_calculation_version\` VARCHAR(80) NOT NULL,
        \`input_snapshot\` JSON NOT NULL,
        \`started_at\` DATETIME(3) NULL,
        \`completed_at\` DATETIME(3) NULL,
        \`failed_at\` DATETIME(3) NULL,
        \`failure_code\` VARCHAR(80) NULL,
        \`failure_message\` VARCHAR(500) NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_flight_analyses_flight_plan_id_created_at\` (\`flight_plan_id\`, \`created_at\`),
        KEY \`idx_flight_analyses_status\` (\`status\`),
        KEY \`idx_flight_analyses_input_hash\` (\`input_hash\`),
        CONSTRAINT \`chk_flight_analyses_input_hash\`
          CHECK (\`input_hash\` REGEXP '^[0-9a-f]{64}$'),
        CONSTRAINT \`chk_flight_analyses_rule_version\`
          CHECK (CHAR_LENGTH(TRIM(\`rule_version\`)) > 0),
        CONSTRAINT \`chk_flight_analyses_calculation_version\`
          CHECK (CHAR_LENGTH(TRIM(\`route_calculation_version\`)) > 0),
        CONSTRAINT \`chk_flight_analyses_completed_at\`
          CHECK (\`completed_at\` IS NULL OR (\`started_at\` IS NOT NULL AND \`completed_at\` >= \`started_at\`)),
        CONSTRAINT \`chk_flight_analyses_failed_at\`
          CHECK (\`failed_at\` IS NULL OR (\`started_at\` IS NOT NULL AND \`failed_at\` >= \`started_at\`)),
        CONSTRAINT \`fk_flight_analyses_flight_plan_id\`
          FOREIGN KEY (\`flight_plan_id\`) REFERENCES \`flight_plans\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);

    await queryRunner.query(`
      CREATE TABLE \`analysis_segments\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`flight_analysis_id\` BIGINT UNSIGNED NOT NULL,
        \`segment_index\` INT UNSIGNED NOT NULL,
        \`type\` ENUM('OUTBOUND', 'RETURN_HOME') NOT NULL,
        \`from_waypoint_type\` ENUM('HOME', 'WAYPOINT') NOT NULL,
        \`from_waypoint_order\` INT UNSIGNED NOT NULL,
        \`from_latitude\` DECIMAL(10,7) NOT NULL,
        \`from_longitude\` DECIMAL(10,7) NOT NULL,
        \`from_altitude_meters\` DECIMAL(10,3) NOT NULL,
        \`to_waypoint_type\` ENUM('HOME', 'WAYPOINT') NOT NULL,
        \`to_waypoint_order\` INT UNSIGNED NOT NULL,
        \`to_latitude\` DECIMAL(10,7) NOT NULL,
        \`to_longitude\` DECIMAL(10,7) NOT NULL,
        \`to_altitude_meters\` DECIMAL(10,3) NOT NULL,
        \`distance_meters\` DECIMAL(14,3) NOT NULL,
        \`speed_mps\` DECIMAL(10,3) NOT NULL,
        \`speed_source\` VARCHAR(40) NOT NULL,
        \`travel_seconds\` DECIMAL(14,3) NOT NULL,
        \`cumulative_distance_meters\` DECIMAL(14,3) NOT NULL,
        \`cumulative_elapsed_seconds\` DECIMAL(14,3) NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_analysis_segments_flight_analysis_id_segment_index\` (\`flight_analysis_id\`, \`segment_index\`),
        KEY \`idx_analysis_segments_flight_analysis_id\` (\`flight_analysis_id\`),
        CONSTRAINT \`chk_analysis_segments_coordinates\`
          CHECK (
            \`from_latitude\` BETWEEN -90 AND 90 AND \`to_latitude\` BETWEEN -90 AND 90
            AND \`from_longitude\` BETWEEN -180 AND 180 AND \`to_longitude\` BETWEEN -180 AND 180
          ),
        CONSTRAINT \`chk_analysis_segments_nonnegative\`
          CHECK (
            \`from_altitude_meters\` >= 0 AND \`to_altitude_meters\` >= 0
            AND \`distance_meters\` >= 0 AND \`travel_seconds\` >= 0
            AND \`cumulative_distance_meters\` >= 0 AND \`cumulative_elapsed_seconds\` >= 0
          ),
        CONSTRAINT \`chk_analysis_segments_speed\` CHECK (\`speed_mps\` > 0),
        CONSTRAINT \`fk_analysis_segments_flight_analysis_id\`
          FOREIGN KEY (\`flight_analysis_id\`) REFERENCES \`flight_analyses\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);

    await queryRunner.query(`
      CREATE TABLE \`risk_findings\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`flight_analysis_id\` BIGINT UNSIGNED NOT NULL,
        \`analysis_segment_id\` BIGINT UNSIGNED NULL,
        \`code\` VARCHAR(100) NOT NULL,
        \`severity\` ENUM('INFO', 'WARNING', 'CRITICAL') NOT NULL,
        \`is_blocker\` BOOLEAN NOT NULL DEFAULT FALSE,
        \`message\` TEXT NOT NULL,
        \`recommendation\` TEXT NULL,
        \`source_metadata\` JSON NULL,
        \`location\` POINT SRID 4326 NULL,
        \`location_metadata\` JSON NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_risk_findings_flight_analysis_id\` (\`flight_analysis_id\`),
        KEY \`idx_risk_findings_severity\` (\`severity\`),
        KEY \`idx_risk_findings_is_blocker\` (\`is_blocker\`),
        KEY \`idx_risk_findings_analysis_segment_id\` (\`analysis_segment_id\`),
        CONSTRAINT \`chk_risk_findings_code\` CHECK (CHAR_LENGTH(TRIM(\`code\`)) > 0),
        CONSTRAINT \`fk_risk_findings_flight_analysis_id\`
          FOREIGN KEY (\`flight_analysis_id\`) REFERENCES \`flight_analyses\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`fk_risk_findings_analysis_segment_id\`
          FOREIGN KEY (\`analysis_segment_id\`) REFERENCES \`analysis_segments\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);

    await queryRunner.query(`
      CREATE TABLE \`analysis_provider_snapshots\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`flight_analysis_id\` BIGINT UNSIGNED NOT NULL,
        \`provider_name\` VARCHAR(80) NOT NULL,
        \`provider_version\` VARCHAR(80) NULL,
        \`source_version\` VARCHAR(160) NULL,
        \`data_version\` VARCHAR(160) NULL,
        \`fetched_at\` DATETIME(3) NULL,
        \`valid_at\` DATETIME(3) NULL,
        \`forecast_at\` DATETIME(3) NULL,
        \`expires_at\` DATETIME(3) NULL,
        \`freshness_status\` ENUM('FRESH', 'STALE', 'EXPIRED', 'UNKNOWN') NOT NULL,
        \`quality_metadata\` JSON NULL,
        \`coverage_metadata\` JSON NULL,
        \`request_reference_id\` VARCHAR(160) NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_analysis_provider_snapshots_flight_analysis_id\` (\`flight_analysis_id\`),
        KEY \`idx_analysis_provider_snapshots_provider_name\` (\`provider_name\`),
        KEY \`idx_analysis_provider_snapshots_expires_at\` (\`expires_at\`),
        CONSTRAINT \`chk_analysis_provider_snapshots_provider_name\`
          CHECK (CHAR_LENGTH(TRIM(\`provider_name\`)) > 0),
        CONSTRAINT \`chk_analysis_provider_snapshots_expiry\`
          CHECK (\`expires_at\` IS NULL OR \`fetched_at\` IS NULL OR \`expires_at\` >= \`fetched_at\`),
        CONSTRAINT \`fk_analysis_provider_snapshots_flight_analysis_id\`
          FOREIGN KEY (\`flight_analysis_id\`) REFERENCES \`flight_analyses\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE \`analysis_provider_snapshots\`');
    await queryRunner.query('DROP TABLE \`risk_findings\`');
    await queryRunner.query('DROP TABLE \`analysis_segments\`');
    await queryRunner.query('DROP TABLE \`flight_analyses\`');
  }
}
