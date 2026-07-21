import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddWeatherEvaluationOutput1784534000000 implements MigrationInterface {
  name = 'AddWeatherEvaluationOutput1784534000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        MODIFY COLUMN \`progress_stage\`
          ENUM('QUEUED', 'SNAPSHOT_VALIDATION', 'ROUTE_PREPARATION', 'RESTRICTED_ZONE_ANALYSIS', 'WEATHER_DATA_COLLECTION', 'WEATHER_EVALUATION', 'SEGMENT_PROCESSING', 'FINALIZING', 'COMPLETED', 'FAILED')
          NOT NULL DEFAULT 'QUEUED'
    `);
    await queryRunner.query(`
      ALTER TABLE \`analysis_weather_snapshots\`
        ADD COLUMN \`status\` ENUM('SUCCESS', 'FAILED', 'STALE_FALLBACK', 'UNSUPPORTED', 'MISSING_FIELDS') NOT NULL DEFAULT 'SUCCESS' AFTER \`target_at\`,
        ADD COLUMN \`failure_code\` VARCHAR(100) NULL AFTER \`status\`,
        MODIFY COLUMN \`forecast_at\` DATETIME(3) NULL,
        MODIFY COLUMN \`fetched_at\` DATETIME(3) NULL,
        MODIFY COLUMN \`expires_at\` DATETIME(3) NULL,
        MODIFY COLUMN \`normalized_payload\` JSON NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM \`analysis_weather_snapshots\`
      WHERE \`status\` <> 'SUCCESS' OR \`forecast_at\` IS NULL OR \`fetched_at\` IS NULL OR \`expires_at\` IS NULL OR \`normalized_payload\` IS NULL
    `);
    await queryRunner.query(`
      ALTER TABLE \`analysis_weather_snapshots\`
        DROP COLUMN \`failure_code\`,
        DROP COLUMN \`status\`,
        MODIFY COLUMN \`forecast_at\` DATETIME(3) NOT NULL,
        MODIFY COLUMN \`fetched_at\` DATETIME(3) NOT NULL,
        MODIFY COLUMN \`expires_at\` DATETIME(3) NOT NULL,
        MODIFY COLUMN \`normalized_payload\` JSON NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        MODIFY COLUMN \`progress_stage\`
          ENUM('QUEUED', 'SNAPSHOT_VALIDATION', 'ROUTE_PREPARATION', 'RESTRICTED_ZONE_ANALYSIS', 'WEATHER_DATA_COLLECTION', 'SEGMENT_PROCESSING', 'FINALIZING', 'COMPLETED', 'FAILED')
          NOT NULL DEFAULT 'QUEUED'
    `);
  }
}
