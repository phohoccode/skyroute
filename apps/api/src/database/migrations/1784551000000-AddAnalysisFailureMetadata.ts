import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAnalysisFailureMetadata1784551000000 implements MigrationInterface {
  public name = 'AddAnalysisFailureMetadata1784551000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE \`flight_analyses\`
      ADD COLUMN \`failed_stage\` varchar(80) NULL AFTER \`failure_message\`,
      ADD COLUMN \`failure_retryable\` tinyint(1) NULL AFTER \`failed_stage\``);
    await queryRunner.query(`UPDATE \`flight_analyses\`
      SET \`failed_stage\` = CASE
        WHEN \`status\` = 'FAILED' AND \`progress_percent\` = 82 THEN 'WEATHER_DATA_COLLECTION'
        WHEN \`status\` = 'FAILED' AND \`progress_percent\` = 65 THEN 'RESTRICTED_ZONE_ANALYSIS'
        WHEN \`status\` = 'FAILED' THEN \`progress_stage\`
        ELSE NULL
      END,
      \`failure_retryable\` = CASE
        WHEN \`status\` <> 'FAILED' THEN NULL
        WHEN \`failure_code\` IN ('ANALYSIS_ENQUEUE_FAILED', 'ANALYSIS_PROCESSING_FAILED') THEN 1
        ELSE 0
      END`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE \`flight_analyses\`
      DROP COLUMN \`failure_retryable\`,
      DROP COLUMN \`failed_stage\``);
  }
}
