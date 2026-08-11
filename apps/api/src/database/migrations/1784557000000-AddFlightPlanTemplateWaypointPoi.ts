import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddFlightPlanTemplateWaypointPoi1784557000000 implements MigrationInterface {
  public readonly name = 'AddFlightPlanTemplateWaypointPoi1784557000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_template_version_waypoints\`
        ADD COLUMN \`poi_type\` ENUM('VIDEO', 'PHOTO', 'SCENIC') NULL AFTER \`type\`,
        ADD COLUMN \`poi_title\` VARCHAR(160) NULL AFTER \`poi_type\`,
        ADD COLUMN \`poi_description\` VARCHAR(1000) NULL AFTER \`poi_title\`,
        ADD CONSTRAINT \`chk_template_version_waypoints_poi_complete\`
          CHECK (
            (\`poi_type\` IS NULL AND \`poi_title\` IS NULL AND \`poi_description\` IS NULL)
            OR
            (\`poi_type\` IS NOT NULL AND \`poi_title\` IS NOT NULL
              AND CHAR_LENGTH(TRIM(\`poi_title\`)) BETWEEN 1 AND 160
              AND (\`poi_description\` IS NULL OR CHAR_LENGTH(\`poi_description\`) <= 1000))
          )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_plan_template_version_waypoints\`
        DROP CHECK \`chk_template_version_waypoints_poi_complete\`,
        DROP COLUMN \`poi_description\`,
        DROP COLUMN \`poi_title\`,
        DROP COLUMN \`poi_type\`
    `);
  }
}
