import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddConfirmedTemplateUsageIndex1784559000000 implements MigrationInterface {
  public readonly name = 'AddConfirmedTemplateUsageIndex1784559000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_logs\`
        ADD KEY \`idx_flight_logs_plan_quality_archived\`
          (\`flight_plan_id\`, \`quality_status\`, \`archived_at\`)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_logs\`
        DROP INDEX \`idx_flight_logs_plan_quality_archived\`
    `);
  }
}
