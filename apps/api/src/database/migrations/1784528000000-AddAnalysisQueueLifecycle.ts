import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAnalysisQueueLifecycle1784528000000 implements MigrationInterface {
  name = 'AddAnalysisQueueLifecycle1784528000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        ADD COLUMN \`idempotency_key\` CHAR(64) NULL AFTER \`input_hash\`,
        ADD COLUMN \`job_id\` VARCHAR(80) NULL AFTER \`idempotency_key\`,
        ADD COLUMN \`job_contract_version\` VARCHAR(32) NOT NULL DEFAULT 'mvp-v1' AFTER \`job_id\`,
        ADD COLUMN \`execution_capabilities\` JSON NULL AFTER \`input_snapshot\`,
        ADD COLUMN \`progress_percent\` TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER \`execution_capabilities\`,
        ADD COLUMN \`progress_stage\` ENUM('QUEUED', 'SNAPSHOT_VALIDATION', 'ROUTE_PREPARATION', 'SEGMENT_PROCESSING', 'FINALIZING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'QUEUED' AFTER \`progress_percent\`,
        ADD COLUMN \`attempt_count\` INT UNSIGNED NOT NULL DEFAULT 0 AFTER \`progress_stage\`,
        ADD COLUMN \`queued_at\` DATETIME(3) NULL AFTER \`attempt_count\`
    `);
    await queryRunner.query(`
      UPDATE \`flight_analyses\`
         SET \`idempotency_key\` = SHA2(CONCAT('legacy-analysis:', \`id\`), 256),
             \`queued_at\` = \`created_at\`
       WHERE \`idempotency_key\` IS NULL
    `);
    await queryRunner.query(
      'ALTER TABLE `flight_analyses` MODIFY COLUMN `idempotency_key` CHAR(64) NOT NULL',
    );
    await queryRunner.query(
      'ALTER TABLE `flight_analyses` MODIFY COLUMN `queued_at` DATETIME(3) NOT NULL',
    );
    await queryRunner.query(
      'ALTER TABLE `flight_analyses` ADD UNIQUE KEY `uq_flight_analyses_idempotency_key` (`idempotency_key`)',
    );
    await queryRunner.query(
      'ALTER TABLE `flight_analyses` ADD UNIQUE KEY `uq_flight_analyses_job_id` (`job_id`)',
    );
    await queryRunner.query(
      'ALTER TABLE `flight_analyses` ADD KEY `idx_flight_analyses_status_queued_at` (`status`, `queued_at`)',
    );
    await queryRunner.query(
      'ALTER TABLE `flight_analyses` ADD CONSTRAINT `chk_flight_analyses_progress_percent` CHECK (`progress_percent` BETWEEN 0 AND 100)',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `flight_analyses` DROP CONSTRAINT `chk_flight_analyses_progress_percent`',
    );
    await queryRunner.query(
      'ALTER TABLE `flight_analyses` DROP INDEX `idx_flight_analyses_status_queued_at`',
    );
    await queryRunner.query('ALTER TABLE `flight_analyses` DROP INDEX `uq_flight_analyses_job_id`');
    await queryRunner.query(
      'ALTER TABLE `flight_analyses` DROP INDEX `uq_flight_analyses_idempotency_key`',
    );
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        DROP COLUMN \`queued_at\`,
        DROP COLUMN \`attempt_count\`,
        DROP COLUMN \`progress_stage\`,
        DROP COLUMN \`progress_percent\`,
        DROP COLUMN \`execution_capabilities\`,
        DROP COLUMN \`job_contract_version\`,
        DROP COLUMN \`job_id\`,
        DROP COLUMN \`idempotency_key\`
    `);
  }
}
