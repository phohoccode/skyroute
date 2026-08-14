import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateFlightPlanTemplateReviews1784561000000 implements MigrationInterface {
  public readonly name = 'CreateFlightPlanTemplateReviews1784561000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`flight_plan_template_reviews\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`rating_id\` BIGINT UNSIGNED NOT NULL,
        \`body\` VARCHAR(1500) NOT NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_template_reviews_rating\` (\`rating_id\`),
        CONSTRAINT \`fk_template_reviews_rating\`
          FOREIGN KEY (\`rating_id\`) REFERENCES \`flight_plan_template_ratings\` (\`id\`)
          ON DELETE CASCADE ON UPDATE RESTRICT,
        CONSTRAINT \`chk_template_reviews_body\`
          CHECK (CHAR_LENGTH(TRIM(\`body\`)) BETWEEN 1 AND 1500)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `flight_plan_template_reviews`');
  }
}
