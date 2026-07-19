import type { MigrationInterface, QueryRunner } from 'typeorm';

export class StrengthenUserDroneConfigurationConstraints1784521000000 implements MigrationInterface {
  name = 'StrengthenUserDroneConfigurationConstraints1784521000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `user_drones` DROP CHECK `chk_user_drones_model_or_custom`',
    );
    await queryRunner.query(`
      ALTER TABLE \`user_drones\`
      ADD CONSTRAINT \`chk_user_drones_standard_or_custom\`
        CHECK (
          (\`is_custom_configuration\` = TRUE AND \`drone_model_id\` IS NULL AND \`custom_specs\` IS NOT NULL)
          OR
          (\`is_custom_configuration\` = FALSE AND \`drone_model_id\` IS NOT NULL AND \`custom_specs\` IS NULL)
        ),
      ADD CONSTRAINT \`chk_user_drones_archive_state\`
        CHECK (
          (\`status\` = 'ACTIVE' AND \`archived_at\` IS NULL)
          OR
          (\`status\` = 'ARCHIVED' AND \`archived_at\` IS NOT NULL)
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`user_drones\`
      DROP CHECK \`chk_user_drones_archive_state\`,
      DROP CHECK \`chk_user_drones_standard_or_custom\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`user_drones\`
      ADD CONSTRAINT \`chk_user_drones_model_or_custom\`
        CHECK (\`is_custom_configuration\` = TRUE OR \`drone_model_id\` IS NOT NULL)
    `);
  }
}
