import type { MigrationInterface, QueryRunner } from 'typeorm';

function countFromResult(result: unknown): number {
  if (!Array.isArray(result)) throw new Error('Unable to inspect persisted battery reserves.');
  const first: unknown = result[0];
  if (typeof first !== 'object' || first === null) {
    throw new Error('Unable to inspect persisted battery reserves.');
  }
  const count = Number((first as Readonly<Record<string, unknown>>).count);
  if (!Number.isFinite(count)) throw new Error('Unable to inspect persisted battery reserves.');
  return count;
}

export class AllowFlightPlanReserveInBatteryResults1784552000000 implements MigrationInterface {
  public name = 'AllowFlightPlanReserveInBatteryResults1784552000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE \`analysis_battery_estimates\`
      DROP CHECK \`chk_analysis_battery_estimates_reserve\`,
      ADD CONSTRAINT \`chk_analysis_battery_estimates_reserve\`
        CHECK (\`reserve_percent\` BETWEEN 0 AND 100)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const result: unknown = await queryRunner.query(`SELECT COUNT(*) AS \`count\`
      FROM \`analysis_battery_estimates\`
      WHERE \`reserve_percent\` < 20 OR \`reserve_percent\` > 25`);
    if (countFromResult(result) > 0) {
      throw new Error(
        'Cannot restore the 20 to 25 percent reserve constraint while wider reserve results exist.',
      );
    }
    await queryRunner.query(`ALTER TABLE \`analysis_battery_estimates\`
      DROP CHECK \`chk_analysis_battery_estimates_reserve\`,
      ADD CONSTRAINT \`chk_analysis_battery_estimates_reserve\`
        CHECK (\`reserve_percent\` BETWEEN 20 AND 25)`);
  }
}
