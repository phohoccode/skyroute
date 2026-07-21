import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAnalysisWeatherSnapshots1784533000000 implements MigrationInterface {
  name = 'CreateAnalysisWeatherSnapshots1784533000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        MODIFY COLUMN \`progress_stage\`
          ENUM('QUEUED', 'SNAPSHOT_VALIDATION', 'ROUTE_PREPARATION', 'RESTRICTED_ZONE_ANALYSIS', 'WEATHER_DATA_COLLECTION', 'SEGMENT_PROCESSING', 'FINALIZING', 'COMPLETED', 'FAILED')
          NOT NULL DEFAULT 'QUEUED'
    `);
    await queryRunner.query(`
      ALTER TABLE \`analysis_provider_snapshots\`
        MODIFY COLUMN \`provider_type\`
          ENUM('FOUNDATION', 'RESTRICTED_ZONES', 'WEATHER') NOT NULL DEFAULT 'FOUNDATION'
    `);
    await queryRunner.query(`
      CREATE TABLE \`analysis_weather_snapshots\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`flight_analysis_id\` BIGINT UNSIGNED NOT NULL,
        \`sample_key\` CHAR(64) NOT NULL,
        \`sample_type\` ENUM('HOME', 'WAYPOINT', 'SEGMENT_MIDPOINT') NOT NULL,
        \`segment_index\` INT UNSIGNED NULL,
        \`waypoint_type\` ENUM('HOME', 'WAYPOINT') NULL,
        \`waypoint_order\` INT UNSIGNED NULL,
        \`latitude\` DECIMAL(10,7) NOT NULL,
        \`longitude\` DECIMAL(10,7) NOT NULL,
        \`target_at\` DATETIME(3) NOT NULL,
        \`forecast_at\` DATETIME(3) NOT NULL,
        \`fetched_at\` DATETIME(3) NOT NULL,
        \`expires_at\` DATETIME(3) NOT NULL,
        \`provider_name\` VARCHAR(80) NOT NULL,
        \`provider_version\` VARCHAR(80) NOT NULL,
        \`cache_hit\` BOOLEAN NOT NULL DEFAULT FALSE,
        \`normalized_payload\` JSON NOT NULL,
        \`quality_metadata\` JSON NOT NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_analysis_weather_snapshots_analysis_sample_key\` (\`flight_analysis_id\`, \`sample_key\`),
        KEY \`idx_analysis_weather_snapshots_analysis_target_at\` (\`flight_analysis_id\`, \`target_at\`),
        CONSTRAINT \`chk_analysis_weather_snapshots_coordinates\` CHECK (\`latitude\` BETWEEN -90 AND 90 AND \`longitude\` BETWEEN -180 AND 180),
        CONSTRAINT \`chk_analysis_weather_snapshots_expiry\` CHECK (\`expires_at\` >= \`fetched_at\`),
        CONSTRAINT \`fk_analysis_weather_snapshots_flight_analysis_id\`
          FOREIGN KEY (\`flight_analysis_id\`) REFERENCES \`flight_analyses\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE \`analysis_weather_snapshots\`');
    await queryRunner.query(`
      ALTER TABLE \`analysis_provider_snapshots\`
        MODIFY COLUMN \`provider_type\`
          ENUM('FOUNDATION', 'RESTRICTED_ZONES') NOT NULL DEFAULT 'FOUNDATION'
    `);
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        MODIFY COLUMN \`progress_stage\`
          ENUM('QUEUED', 'SNAPSHOT_VALIDATION', 'ROUTE_PREPARATION', 'RESTRICTED_ZONE_ANALYSIS', 'SEGMENT_PROCESSING', 'FINALIZING', 'COMPLETED', 'FAILED')
          NOT NULL DEFAULT 'QUEUED'
    `);
  }
}
