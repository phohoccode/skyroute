import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPerformanceIndexes1784549000000 implements MigrationInterface {
  public name = 'AddPerformanceIndexes1784549000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE \`flight_plans\`
      ADD INDEX \`idx_flight_plans_owner_archived_scheduled_id\` (\`owner_id\`, \`archived_at\`, \`scheduled_at\`, \`id\`),
      ADD INDEX \`idx_flight_plans_owner_status_archived_scheduled_id\` (\`owner_id\`, \`status\`, \`archived_at\`, \`scheduled_at\`, \`id\`)`);
    await queryRunner.query(
      'ALTER TABLE `flight_plans` DROP INDEX `idx_flight_plans_owner_id_status`',
    );
    await queryRunner.query(`ALTER TABLE \`flight_logs\`
      ADD INDEX \`idx_flight_logs_owner_archived_created_id\` (\`owner_id\`, \`archived_at\`, \`created_at\`, \`id\`),
      ADD INDEX \`idx_flight_logs_owner_quality_created_id\` (\`owner_id\`, \`quality_status\`, \`created_at\`, \`id\`),
      ADD INDEX \`idx_flight_logs_owner_plan_created_id\` (\`owner_id\`, \`flight_plan_id\`, \`created_at\`, \`id\`)`);
    await queryRunner.query(`ALTER TABLE \`flight_log_source_files\`
      ADD INDEX \`idx_flight_log_source_files_scan_completed_id\` (\`scan_status\`, \`scan_completed_at\`, \`id\`)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `flight_log_source_files` DROP INDEX `idx_flight_log_source_files_scan_completed_id`',
    );
    await queryRunner.query(`ALTER TABLE \`flight_logs\`
      DROP INDEX \`idx_flight_logs_owner_plan_created_id\`,
      DROP INDEX \`idx_flight_logs_owner_quality_created_id\`,
      DROP INDEX \`idx_flight_logs_owner_archived_created_id\``);
    await queryRunner.query(
      'ALTER TABLE `flight_plans` ADD INDEX `idx_flight_plans_owner_id_status` (`owner_id`, `status`)',
    );
    await queryRunner.query(`ALTER TABLE \`flight_plans\`
      DROP INDEX \`idx_flight_plans_owner_status_archived_scheduled_id\`,
      DROP INDEX \`idx_flight_plans_owner_archived_scheduled_id\``);
  }
}
