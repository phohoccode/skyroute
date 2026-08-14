import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateFlightPlanTemplateRatings1784560000000 implements MigrationInterface {
  public readonly name = 'CreateFlightPlanTemplateRatings1784560000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`flight_plan_template_ratings\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`template_id\` BIGINT UNSIGNED NOT NULL,
        \`template_version_id\` BIGINT UNSIGNED NOT NULL,
        \`user_id\` BIGINT UNSIGNED NOT NULL,
        \`score\` TINYINT UNSIGNED NOT NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_template_ratings_user_template\` (\`user_id\`, \`template_id\`),
        KEY \`idx_template_ratings_template_score\` (\`template_id\`, \`score\`),
        KEY \`idx_template_ratings_version\` (\`template_version_id\`),
        CONSTRAINT \`fk_template_ratings_template\`
          FOREIGN KEY (\`template_id\`) REFERENCES \`flight_plan_templates\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`fk_template_ratings_version_template\`
          FOREIGN KEY (\`template_version_id\`, \`template_id\`)
          REFERENCES \`flight_plan_template_versions\` (\`id\`, \`template_id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`fk_template_ratings_user\`
          FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`chk_template_ratings_score\` CHECK (\`score\` BETWEEN 1 AND 5)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `flight_plan_template_ratings`');
  }
}
