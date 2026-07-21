import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBatteryCapacityBreachMetadata1784537000000 implements MigrationInterface {
  name = 'AddBatteryCapacityBreachMetadata1784537000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`analysis_battery_estimates\`
        ADD COLUMN \`capacity_breach_timeline_key\` CHAR(64) NULL AFTER \`upper_reserve_passes\`
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`analysis_battery_estimates\`
        DROP COLUMN \`capacity_breach_timeline_key\`
    `);
  }
}
