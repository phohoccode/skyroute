import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSafetyScoring1784539000000 implements MigrationInterface {
  name = 'AddSafetyScoring1784539000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE safety_rule_sets
        ADD COLUMN supersedes_safety_rule_set_id BIGINT UNSIGNED NULL AFTER effective_until,
        ADD KEY idx_safety_rule_sets_supersedes (supersedes_safety_rule_set_id),
        ADD CONSTRAINT fk_safety_rule_sets_supersedes FOREIGN KEY (supersedes_safety_rule_set_id) REFERENCES safety_rule_sets (id) ON DELETE RESTRICT ON UPDATE RESTRICT
    `);
    await queryRunner.query(`
      ALTER TABLE flight_analyses
        MODIFY COLUMN progress_stage ENUM(
          'QUEUED', 'SNAPSHOT_VALIDATION', 'ROUTE_PREPARATION', 'RESTRICTED_ZONE_ANALYSIS',
          'WEATHER_DATA_COLLECTION', 'WEATHER_EVALUATION', 'TERRAIN_DATA_COLLECTION',
          'TERRAIN_EVALUATION', 'BATTERY_ESTIMATION', 'HARD_RULE_EVALUATION', 'SAFETY_SCORING',
          'SEGMENT_PROCESSING', 'FINALIZING', 'COMPLETED', 'FAILED'
        ) NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE analysis_safety_evaluations
        MODIFY COLUMN status ENUM('HARD_RULES_COMPLETED', 'COMPLETED', 'FAILED') NOT NULL,
        ADD COLUMN safety_score TINYINT UNSIGNED NULL AFTER failure_code,
        ADD COLUMN base_score TINYINT UNSIGNED NULL AFTER safety_score,
        ADD COLUMN total_penalty DECIMAL(10,3) NULL AFTER base_score,
        ADD COLUMN score_formula_version VARCHAR(80) NULL AFTER total_penalty,
        ADD COLUMN score_config_version VARCHAR(80) NULL AFTER score_formula_version,
        ADD COLUMN score_config_hash CHAR(64) NULL AFTER score_config_version,
        ADD COLUMN score_breakdown JSON NULL AFTER score_config_hash,
        ADD COLUMN confidence_score TINYINT UNSIGNED NULL AFTER score_breakdown,
        ADD COLUMN confidence_level ENUM('HIGH', 'MEDIUM', 'LOW', 'UNAVAILABLE') NULL AFTER confidence_score,
        ADD COLUMN confidence_version VARCHAR(80) NULL AFTER confidence_level,
        ADD COLUMN confidence_reasons JSON NULL AFTER confidence_version,
        ADD COLUMN confidence_components JSON NULL AFTER confidence_reasons,
        ADD COLUMN safety_status ENUM('BLOCKED', 'WARNING', 'READY_CANDIDATE') NULL AFTER confidence_components,
        ADD COLUMN status_policy_version VARCHAR(80) NULL AFTER safety_status,
        ADD COLUMN status_reasons JSON NULL AFTER status_policy_version,
        ADD COLUMN scoring_calculated_at DATETIME(3) NULL AFTER status_reasons,
        ADD COLUMN status_resolved_at DATETIME(3) NULL AFTER scoring_calculated_at,
        ADD CONSTRAINT chk_analysis_safety_evaluations_score_range CHECK (safety_score IS NULL OR safety_score BETWEEN 0 AND 100),
        ADD CONSTRAINT chk_analysis_safety_evaluations_confidence_range CHECK (confidence_score IS NULL OR confidence_score BETWEEN 0 AND 100)
    `);
    await queryRunner.query(`
      CREATE TABLE analysis_safety_penalties (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        analysis_safety_evaluation_id BIGINT UNSIGNED NOT NULL,
        safety_rule_id BIGINT UNSIGNED NOT NULL,
        penalty_key CHAR(64) NOT NULL,
        rule_code VARCHAR(120) NOT NULL,
        reason_code VARCHAR(120) NOT NULL,
        category ENUM('RESTRICTED_ZONE', 'WEATHER', 'TERRAIN', 'BATTERY', 'DATA_QUALITY', 'SYSTEM') NOT NULL,
        penalty_points DECIMAL(10,3) NOT NULL,
        raw_value DECIMAL(18,6) NULL,
        threshold_value DECIMAL(18,6) NULL,
        source_references JSON NOT NULL,
        finding_references JSON NOT NULL,
        location_metadata JSON NULL,
        context_metadata JSON NOT NULL,
        evaluation_order INT UNSIGNED NOT NULL,
        score_formula_version VARCHAR(80) NOT NULL,
        rule_set_version VARCHAR(80) NOT NULL,
        created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        UNIQUE KEY uq_analysis_safety_penalties_evaluation_key (analysis_safety_evaluation_id, penalty_key),
        KEY idx_analysis_safety_penalties_evaluation_order (analysis_safety_evaluation_id, evaluation_order),
        CONSTRAINT chk_analysis_safety_penalties_nonnegative CHECK (penalty_points >= 0),
        CONSTRAINT fk_analysis_safety_penalties_evaluation FOREIGN KEY (analysis_safety_evaluation_id) REFERENCES analysis_safety_evaluations (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT fk_analysis_safety_penalties_rule FOREIGN KEY (safety_rule_id) REFERENCES safety_rules (id) ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE analysis_safety_penalties');
    await queryRunner.query(`
      ALTER TABLE analysis_safety_evaluations
        DROP CHECK chk_analysis_safety_evaluations_score_range,
        DROP CHECK chk_analysis_safety_evaluations_confidence_range,
        DROP COLUMN status_resolved_at, DROP COLUMN scoring_calculated_at,
        DROP COLUMN status_reasons, DROP COLUMN status_policy_version, DROP COLUMN safety_status,
        DROP COLUMN confidence_components, DROP COLUMN confidence_reasons, DROP COLUMN confidence_version,
        DROP COLUMN confidence_level, DROP COLUMN confidence_score, DROP COLUMN score_breakdown,
        DROP COLUMN score_config_hash, DROP COLUMN score_config_version, DROP COLUMN score_formula_version,
        DROP COLUMN total_penalty, DROP COLUMN base_score, DROP COLUMN safety_score,
        MODIFY COLUMN status ENUM('COMPLETED', 'FAILED') NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE flight_analyses
        MODIFY COLUMN progress_stage ENUM(
          'QUEUED', 'SNAPSHOT_VALIDATION', 'ROUTE_PREPARATION', 'RESTRICTED_ZONE_ANALYSIS',
          'WEATHER_DATA_COLLECTION', 'WEATHER_EVALUATION', 'TERRAIN_DATA_COLLECTION',
          'TERRAIN_EVALUATION', 'BATTERY_ESTIMATION', 'HARD_RULE_EVALUATION',
          'SEGMENT_PROCESSING', 'FINALIZING', 'COMPLETED', 'FAILED'
        ) NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE safety_rule_sets
        DROP FOREIGN KEY fk_safety_rule_sets_supersedes,
        DROP KEY idx_safety_rule_sets_supersedes,
        DROP COLUMN supersedes_safety_rule_set_id
    `);
  }
}
