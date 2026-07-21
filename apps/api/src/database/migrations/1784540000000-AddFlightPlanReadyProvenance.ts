import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddFlightPlanReadyProvenance1784540000000 implements MigrationInterface {
  name = 'AddFlightPlanReadyProvenance1784540000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE flight_plans
        ADD COLUMN ready_analysis_id BIGINT UNSIGNED NULL AFTER route_version,
        ADD COLUMN ready_safety_evaluation_id BIGINT UNSIGNED NULL AFTER ready_analysis_id,
        ADD COLUMN ready_at DATETIME(3) NULL AFTER ready_safety_evaluation_id,
        ADD COLUMN ready_route_version INT UNSIGNED NULL AFTER ready_at,
        ADD COLUMN ready_input_hash CHAR(64) NULL AFTER ready_route_version,
        ADD COLUMN ready_rule_set_version VARCHAR(80) NULL AFTER ready_input_hash,
        ADD COLUMN ready_safety_status VARCHAR(32) NULL AFTER ready_rule_set_version,
        ADD KEY idx_flight_plans_ready_analysis_id (ready_analysis_id),
        ADD KEY idx_flight_plans_ready_safety_evaluation_id (ready_safety_evaluation_id),
        ADD CONSTRAINT fk_flight_plans_ready_analysis FOREIGN KEY (ready_analysis_id) REFERENCES flight_analyses (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
        ADD CONSTRAINT fk_flight_plans_ready_safety_evaluation FOREIGN KEY (ready_safety_evaluation_id) REFERENCES analysis_safety_evaluations (id) ON DELETE RESTRICT ON UPDATE RESTRICT
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE flight_plans
        DROP FOREIGN KEY fk_flight_plans_ready_safety_evaluation,
        DROP FOREIGN KEY fk_flight_plans_ready_analysis,
        DROP KEY idx_flight_plans_ready_safety_evaluation_id,
        DROP KEY idx_flight_plans_ready_analysis_id,
        DROP COLUMN ready_safety_status,
        DROP COLUMN ready_rule_set_version,
        DROP COLUMN ready_input_hash,
        DROP COLUMN ready_route_version,
        DROP COLUMN ready_at,
        DROP COLUMN ready_safety_evaluation_id,
        DROP COLUMN ready_analysis_id
    `);
  }
}
