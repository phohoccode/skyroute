import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTerrainAnalysisOutput1784535000000 implements MigrationInterface {
  name = 'AddTerrainAnalysisOutput1784535000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        MODIFY COLUMN \`progress_stage\`
          ENUM('QUEUED', 'SNAPSHOT_VALIDATION', 'ROUTE_PREPARATION', 'RESTRICTED_ZONE_ANALYSIS', 'WEATHER_DATA_COLLECTION', 'WEATHER_EVALUATION', 'TERRAIN_DATA_COLLECTION', 'TERRAIN_EVALUATION', 'SEGMENT_PROCESSING', 'FINALIZING', 'COMPLETED', 'FAILED')
          NOT NULL DEFAULT 'QUEUED'
    `);
    await queryRunner.query(`
      ALTER TABLE \`analysis_provider_snapshots\`
        MODIFY COLUMN \`provider_type\`
          ENUM('FOUNDATION', 'RESTRICTED_ZONES', 'WEATHER', 'TERRAIN') NOT NULL DEFAULT 'FOUNDATION'
    `);
    await queryRunner.query(`
      CREATE TABLE \`analysis_terrain_samples\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`flight_analysis_id\` BIGINT UNSIGNED NOT NULL,
        \`sample_key\` CHAR(64) NOT NULL,
        \`segment_index\` INT UNSIGNED NOT NULL,
        \`segment_type\` ENUM('OUTBOUND', 'RETURN_HOME') NOT NULL,
        \`occurrence_type\` ENUM('HOME', 'RETURN_HOME', 'SEGMENT_INTERMEDIATE', 'WAYPOINT_BOUNDARY') NOT NULL,
        \`latitude\` DECIMAL(10,7) NOT NULL,
        \`longitude\` DECIMAL(10,7) NOT NULL,
        \`location\` POINT NOT NULL SRID 4326,
        \`cumulative_distance_meters\` DECIMAL(14,3) NOT NULL,
        \`distance_along_segment_meters\` DECIMAL(14,3) NOT NULL,
        \`terrain_elevation_meters\` DECIMAL(12,3) NULL,
        \`planned_altitude_meters\` DECIMAL(12,3) NULL,
        \`clearance_meters\` DECIMAL(12,3) NULL,
        \`status\` ENUM('SUCCESS', 'NO_DATA', 'FAILED', 'UNSUPPORTED') NOT NULL,
        \`provider_name\` VARCHAR(80) NOT NULL,
        \`provider_version\` VARCHAR(80) NOT NULL,
        \`vertical_datum\` VARCHAR(40) NOT NULL,
        \`horizontal_resolution_meters\` DECIMAL(12,3) NULL,
        \`source_metadata\` JSON NOT NULL,
        \`fetched_at\` DATETIME(3) NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_analysis_terrain_samples_analysis_sample_key\` (\`flight_analysis_id\`, \`sample_key\`),
        KEY \`idx_analysis_terrain_samples_analysis_route_order\` (\`flight_analysis_id\`, \`cumulative_distance_meters\`),
        SPATIAL INDEX \`sp_idx_analysis_terrain_samples_location\` (\`location\`),
        CONSTRAINT \`chk_analysis_terrain_samples_coordinates\` CHECK (\`latitude\` BETWEEN -90 AND 90 AND \`longitude\` BETWEEN -180 AND 180),
        CONSTRAINT \`chk_analysis_terrain_samples_distances\` CHECK (\`cumulative_distance_meters\` >= 0 AND \`distance_along_segment_meters\` >= 0),
        CONSTRAINT \`chk_analysis_terrain_samples_resolution\` CHECK (\`horizontal_resolution_meters\` IS NULL OR \`horizontal_resolution_meters\` > 0),
        CONSTRAINT \`fk_analysis_terrain_samples_flight_analysis_id\`
          FOREIGN KEY (\`flight_analysis_id\`) REFERENCES \`flight_analyses\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE \`analysis_terrain_samples\`');
    await queryRunner.query(`
      DELETE FROM \`risk_findings\`
      WHERE \`finding_metadata_version\` = 'terrain-clearance-mvp-v1'
    `);
    await queryRunner.query(`
      DELETE FROM \`analysis_provider_snapshots\`
      WHERE \`provider_type\` = 'TERRAIN'
    `);
    await queryRunner.query(`
      ALTER TABLE \`analysis_provider_snapshots\`
        MODIFY COLUMN \`provider_type\`
          ENUM('FOUNDATION', 'RESTRICTED_ZONES', 'WEATHER') NOT NULL DEFAULT 'FOUNDATION'
    `);
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        MODIFY COLUMN \`progress_stage\`
          ENUM('QUEUED', 'SNAPSHOT_VALIDATION', 'ROUTE_PREPARATION', 'RESTRICTED_ZONE_ANALYSIS', 'WEATHER_DATA_COLLECTION', 'WEATHER_EVALUATION', 'SEGMENT_PROCESSING', 'FINALIZING', 'COMPLETED', 'FAILED')
          NOT NULL DEFAULT 'QUEUED'
    `);
  }
}
