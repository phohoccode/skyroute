import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAnalysisStreamingAndRetryMetadata1784530000000 implements MigrationInterface {
  name = 'AddAnalysisStreamingAndRetryMetadata1784530000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        ADD \`retry_of_analysis_id\` BIGINT UNSIGNED NULL,
        ADD \`attempt_number\` INT UNSIGNED NOT NULL DEFAULT 1,
        ADD \`lifecycle_version\` INT UNSIGNED NOT NULL DEFAULT 0,
        ADD KEY \`idx_flight_analyses_flight_plan_status_created_at\` (\`flight_plan_id\`, \`status\`, \`created_at\`),
        ADD UNIQUE KEY \`uq_flight_analyses_retry_of_attempt_number\` (\`retry_of_analysis_id\`, \`attempt_number\`),
        ADD CONSTRAINT \`chk_flight_analyses_attempt_number\` CHECK (\`attempt_number\` >= 1),
        ADD CONSTRAINT \`fk_flight_analyses_retry_of_analysis_id\`
          FOREIGN KEY (\`retry_of_analysis_id\`) REFERENCES \`flight_analyses\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        DROP FOREIGN KEY \`fk_flight_analyses_retry_of_analysis_id\`,
        DROP CHECK \`chk_flight_analyses_attempt_number\`,
        DROP INDEX \`uq_flight_analyses_retry_of_attempt_number\`,
        DROP INDEX \`idx_flight_analyses_flight_plan_status_created_at\`,
        DROP COLUMN \`lifecycle_version\`,
        DROP COLUMN \`attempt_number\`,
        DROP COLUMN \`retry_of_analysis_id\`
    `);
  }
}
