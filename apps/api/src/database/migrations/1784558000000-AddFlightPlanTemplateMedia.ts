import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddFlightPlanTemplateMedia1784558000000 implements MigrationInterface {
  public readonly name = 'AddFlightPlanTemplateMedia1784558000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`flight_plan_template_media\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`template_id\` BIGINT UNSIGNED NOT NULL,
        \`card_storage_key\` VARCHAR(512) NOT NULL,
        \`full_storage_key\` VARCHAR(512) NOT NULL,
        \`mime_type\` VARCHAR(80) NOT NULL,
        \`card_byte_size\` INT UNSIGNED NOT NULL,
        \`full_byte_size\` INT UNSIGNED NOT NULL,
        \`width\` INT UNSIGNED NOT NULL,
        \`height\` INT UNSIGNED NOT NULL,
        \`alt_text\` VARCHAR(300) NOT NULL,
        \`caption\` VARCHAR(1000) NULL,
        \`sort_order\` INT UNSIGNED NOT NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_template_media_id_template_id\` (\`id\`, \`template_id\`),
        UNIQUE KEY \`uq_template_media_template_sort_order\` (\`template_id\`, \`sort_order\`),
        UNIQUE KEY \`uq_template_media_card_storage_key\` (\`card_storage_key\`),
        UNIQUE KEY \`uq_template_media_full_storage_key\` (\`full_storage_key\`),
        KEY \`idx_template_media_template_created_id\` (\`template_id\`, \`created_at\`, \`id\`),
        CONSTRAINT \`fk_template_media_template\`
          FOREIGN KEY (\`template_id\`) REFERENCES \`flight_plan_templates\` (\`id\`)
          ON DELETE CASCADE ON UPDATE RESTRICT,
        CONSTRAINT \`chk_template_media_alt_text\`
          CHECK (CHAR_LENGTH(TRIM(\`alt_text\`)) BETWEEN 1 AND 300),
        CONSTRAINT \`chk_template_media_caption\`
          CHECK (\`caption\` IS NULL OR CHAR_LENGTH(\`caption\`) <= 1000)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_templates\`
        ADD COLUMN \`cover_media_id\` BIGINT UNSIGNED NULL AFTER \`pending_version_id\`,
        ADD KEY \`idx_flight_plan_templates_cover_template\` (\`cover_media_id\`, \`id\`),
        ADD CONSTRAINT \`fk_flight_plan_templates_cover_media\`
          FOREIGN KEY (\`cover_media_id\`, \`id\`)
          REFERENCES \`flight_plan_template_media\` (\`id\`, \`template_id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_templates\`
        DROP FOREIGN KEY \`fk_flight_plan_templates_cover_media\`,
        DROP INDEX \`idx_flight_plan_templates_cover_template\`,
        DROP COLUMN \`cover_media_id\`
    `);
    await queryRunner.query('DROP TABLE `flight_plan_template_media`');
  }
}
