import type { MigrationInterface, QueryRunner } from 'typeorm';

export class StrengthenBatteryLifecycleConstraints1784522000000 implements MigrationInterface {
  name = 'StrengthenBatteryLifecycleConstraints1784522000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`batteries\`
      ADD CONSTRAINT \`chk_batteries_archive_state\`
        CHECK (
          (\`status\` = 'ACTIVE' AND \`archived_at\` IS NULL)
          OR
          (\`status\` = 'ARCHIVED' AND \`archived_at\` IS NOT NULL)
        ),
      ADD KEY \`idx_batteries_user_drone_status_archived_at\`
        (\`user_drone_id\`, \`status\`, \`archived_at\`)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`batteries\`
      DROP CHECK \`chk_batteries_archive_state\`,
      DROP INDEX \`idx_batteries_user_drone_status_archived_at\`
    `);
  }
}
