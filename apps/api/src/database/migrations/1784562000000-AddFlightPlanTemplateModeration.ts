import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddFlightPlanTemplateModeration1784562000000 implements MigrationInterface {
  public readonly name = 'AddFlightPlanTemplateModeration1784562000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_templates\`
        ADD COLUMN \`moderated_at\` DATETIME(3) NULL AFTER \`archived_at\`,
        ADD COLUMN \`moderated_by_user_id\` BIGINT UNSIGNED NULL AFTER \`moderated_at\`,
        ADD COLUMN \`moderation_reason\` VARCHAR(500) NULL AFTER \`moderated_by_user_id\`,
        ADD COLUMN \`moderation_revision\` INT UNSIGNED NOT NULL DEFAULT 0 AFTER \`moderation_reason\`,
        ADD CONSTRAINT \`fk_template_moderator\`
          FOREIGN KEY (\`moderated_by_user_id\`) REFERENCES \`users\` (\`id\`)
          ON DELETE SET NULL ON UPDATE RESTRICT
    `);
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_template_reviews\`
        ADD COLUMN \`moderation_status\` ENUM('VISIBLE','HIDDEN','REMOVED') NOT NULL DEFAULT 'VISIBLE' AFTER \`body\`,
        ADD COLUMN \`moderated_at\` DATETIME(3) NULL AFTER \`moderation_status\`,
        ADD COLUMN \`moderated_by_user_id\` BIGINT UNSIGNED NULL AFTER \`moderated_at\`,
        ADD COLUMN \`moderation_reason\` VARCHAR(500) NULL AFTER \`moderated_by_user_id\`,
        ADD COLUMN \`moderation_revision\` INT UNSIGNED NOT NULL DEFAULT 0 AFTER \`moderation_reason\`,
        ADD KEY \`idx_template_reviews_visibility_created_id\` (\`moderation_status\`, \`created_at\`, \`id\`),
        ADD CONSTRAINT \`fk_template_review_moderator\`
          FOREIGN KEY (\`moderated_by_user_id\`) REFERENCES \`users\` (\`id\`)
          ON DELETE SET NULL ON UPDATE RESTRICT
    `);
    await queryRunner.query(`
      CREATE TABLE \`flight_plan_template_reports\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`reporter_user_id\` BIGINT UNSIGNED NOT NULL,
        \`open_reporter_user_id\` BIGINT UNSIGNED
          GENERATED ALWAYS AS (IF(\`status\` = 'OPEN', \`reporter_user_id\`, NULL)) STORED,
        \`target_type\` ENUM('TEMPLATE','REVIEW') NOT NULL,
        \`target_id\` BIGINT UNSIGNED NOT NULL,
        \`template_id\` BIGINT UNSIGNED NULL,
        \`review_id\` BIGINT UNSIGNED NULL,
        \`reported_version_id\` BIGINT UNSIGNED NULL,
        \`target_updated_at\` DATETIME(3) NOT NULL,
        \`reason\` ENUM(
          'SPAM','MISLEADING_INFORMATION','PRIVACY','INTELLECTUAL_PROPERTY',
          'INAPPROPRIATE_CONTENT','SAFETY_OR_LEGAL_MISREPRESENTATION',
          'HARASSMENT_OR_ABUSE','PERSONAL_INFORMATION','OFF_TOPIC','OTHER'
        ) NOT NULL,
        \`details\` VARCHAR(1000) NULL,
        \`status\` ENUM('OPEN','RESOLVED','DISMISSED') NOT NULL DEFAULT 'OPEN',
        \`resolved_by_user_id\` BIGINT UNSIGNED NULL,
        \`resolution_action\` ENUM(
          'TEMPLATE_HIDDEN','TEMPLATE_RESTORED','REVIEW_HIDDEN',
          'REVIEW_RESTORED','REVIEW_REMOVED','REPORT_DISMISSED'
        ) NULL,
        \`resolution_reason\` VARCHAR(500) NULL,
        \`moderator_note\` VARCHAR(1000) NULL,
        \`resolved_at\` DATETIME(3) NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_template_reports_open_reporter_target\`
          (\`open_reporter_user_id\`, \`target_type\`, \`target_id\`),
        KEY \`idx_template_reports_queue\` (\`status\`, \`created_at\`, \`id\`),
        KEY \`idx_template_reports_target\` (\`target_type\`, \`target_id\`, \`status\`),
        KEY \`idx_template_reports_reason\` (\`reason\`, \`status\`),
        CONSTRAINT \`chk_template_reports_other_details\` CHECK (
          \`reason\` <> 'OTHER' OR CHAR_LENGTH(TRIM(COALESCE(\`details\`, ''))) > 0
        ),
        CONSTRAINT \`fk_template_reports_reporter\`
          FOREIGN KEY (\`reporter_user_id\`) REFERENCES \`users\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`fk_template_reports_template\`
          FOREIGN KEY (\`template_id\`) REFERENCES \`flight_plan_templates\` (\`id\`)
          ON DELETE SET NULL ON UPDATE RESTRICT,
        CONSTRAINT \`fk_template_reports_review\`
          FOREIGN KEY (\`review_id\`) REFERENCES \`flight_plan_template_reviews\` (\`id\`)
          ON DELETE SET NULL ON UPDATE RESTRICT,
        CONSTRAINT \`fk_template_reports_version\`
          FOREIGN KEY (\`reported_version_id\`) REFERENCES \`flight_plan_template_versions\` (\`id\`)
          ON DELETE SET NULL ON UPDATE RESTRICT,
        CONSTRAINT \`fk_template_reports_resolver\`
          FOREIGN KEY (\`resolved_by_user_id\`) REFERENCES \`users\` (\`id\`)
          ON DELETE SET NULL ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `flight_plan_template_reports`');
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_template_reviews\`
        DROP FOREIGN KEY \`fk_template_review_moderator\`,
        DROP INDEX \`idx_template_reviews_visibility_created_id\`,
        DROP COLUMN \`moderation_revision\`,
        DROP COLUMN \`moderation_reason\`,
        DROP COLUMN \`moderated_by_user_id\`,
        DROP COLUMN \`moderated_at\`,
        DROP COLUMN \`moderation_status\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_templates\`
        DROP FOREIGN KEY \`fk_template_moderator\`,
        DROP COLUMN \`moderation_revision\`,
        DROP COLUMN \`moderation_reason\`,
        DROP COLUMN \`moderated_by_user_id\`,
        DROP COLUMN \`moderated_at\`
    `);
  }
}
