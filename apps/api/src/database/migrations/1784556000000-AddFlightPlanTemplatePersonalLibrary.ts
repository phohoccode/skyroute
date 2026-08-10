import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddFlightPlanTemplatePersonalLibrary1784556000000 implements MigrationInterface {
  public readonly name = 'AddFlightPlanTemplatePersonalLibrary1784556000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`saved_flight_plan_templates\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`user_id\` BIGINT UNSIGNED NOT NULL,
        \`template_id\` BIGINT UNSIGNED NOT NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_saved_flight_plan_templates_user_template\` (\`user_id\`, \`template_id\`),
        KEY \`idx_saved_flight_plan_templates_user_created_id\` (\`user_id\`, \`created_at\`, \`id\`),
        KEY \`idx_saved_flight_plan_templates_template_id\` (\`template_id\`),
        CONSTRAINT \`fk_saved_flight_plan_templates_user_id\`
          FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`)
          ON DELETE CASCADE ON UPDATE RESTRICT,
        CONSTRAINT \`fk_saved_flight_plan_templates_template_id\`
          FOREIGN KEY (\`template_id\`) REFERENCES \`flight_plan_templates\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
    `);

    await queryRunner.query(`
      ALTER TABLE \`flight_plan_templates\`
        ADD COLUMN \`pending_version_id\` BIGINT UNSIGNED NULL AFTER \`current_version_id\`,
        ADD KEY \`idx_flight_plan_templates_pending_version_template\`
          (\`pending_version_id\`, \`id\`),
        ADD CONSTRAINT \`fk_flight_plan_templates_pending_version\`
          FOREIGN KEY (\`pending_version_id\`, \`id\`)
          REFERENCES \`flight_plan_template_versions\` (\`id\`, \`template_id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
    `);

    await queryRunner.query(`
      ALTER TABLE \`flight_plan_template_versions\`
        ADD COLUMN \`source_flight_plan_id\` BIGINT UNSIGNED NULL AFTER \`version_number\`,
        ADD KEY \`idx_flight_plan_template_versions_source_plan_id\` (\`source_flight_plan_id\`),
        ADD CONSTRAINT \`fk_flight_plan_template_versions_source_plan_id\`
          FOREIGN KEY (\`source_flight_plan_id\`) REFERENCES \`flight_plans\` (\`id\`)
          ON DELETE SET NULL ON UPDATE RESTRICT
    `);
    await queryRunner.query(`
      UPDATE \`flight_plan_template_versions\` version
      JOIN \`flight_plan_templates\` template ON template.\`id\` = version.\`template_id\`
         SET version.\`source_flight_plan_id\` = template.\`source_flight_plan_id\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`flight_plans\`
        ADD KEY \`idx_flight_plans_owner_source_template_created_id\`
          (\`owner_id\`, \`source_template_id\`, \`created_at\`, \`id\`)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_plans\`
        DROP INDEX \`idx_flight_plans_owner_source_template_created_id\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_templates\`
        DROP FOREIGN KEY \`fk_flight_plan_templates_pending_version\`,
        DROP INDEX \`idx_flight_plan_templates_pending_version_template\`,
        DROP COLUMN \`pending_version_id\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_template_versions\`
        DROP FOREIGN KEY \`fk_flight_plan_template_versions_source_plan_id\`,
        DROP INDEX \`idx_flight_plan_template_versions_source_plan_id\`,
        DROP COLUMN \`source_flight_plan_id\`
    `);
    await queryRunner.query('DROP TABLE `saved_flight_plan_templates`');
  }
}
