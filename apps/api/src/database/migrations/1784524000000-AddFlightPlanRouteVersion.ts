import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddFlightPlanRouteVersion1784524000000 implements MigrationInterface {
  name = 'AddFlightPlanRouteVersion1784524000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`flight_plans\`
      ADD COLUMN \`route_version\` INT UNSIGNED NOT NULL DEFAULT 0 AFTER \`reserve_percent\`
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE \`flight_plans\` DROP COLUMN \`route_version\`');
  }
}
