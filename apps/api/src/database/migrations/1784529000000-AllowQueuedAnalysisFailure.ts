import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AllowQueuedAnalysisFailure1784529000000 implements MigrationInterface {
  name = 'AllowQueuedAnalysisFailure1784529000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `flight_analyses` DROP CHECK `chk_flight_analyses_failed_at`',
    );
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        ADD CONSTRAINT \`chk_flight_analyses_failed_at\`
          CHECK (
            \`failed_at\` IS NULL
            OR \`failed_at\` >= COALESCE(\`started_at\`, \`queued_at\`)
          )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `flight_analyses` DROP CHECK `chk_flight_analyses_failed_at`',
    );
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        ADD CONSTRAINT \`chk_flight_analyses_failed_at\`
          CHECK (
            \`failed_at\` IS NULL
            OR (\`started_at\` IS NOT NULL AND \`failed_at\` >= \`started_at\`)
          )
    `);
  }
}
