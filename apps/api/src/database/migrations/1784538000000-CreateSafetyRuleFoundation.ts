import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSafetyRuleFoundation1784538000000 implements MigrationInterface {
  name = 'CreateSafetyRuleFoundation1784538000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`safety_rule_sets\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`key\` VARCHAR(80) NOT NULL,
        \`version\` VARCHAR(80) NOT NULL,
        \`display_name\` VARCHAR(160) NOT NULL,
        \`description\` TEXT NOT NULL,
        \`status\` ENUM('DRAFT', 'PUBLISHED', 'ARCHIVED') NOT NULL,
        \`effective_from\` DATETIME(3) NOT NULL,
        \`effective_until\` DATETIME(3) NULL,
        \`published_at\` DATETIME(3) NULL,
        \`schema_version\` VARCHAR(80) NOT NULL,
        \`config_hash\` CHAR(64) NOT NULL,
        \`source\` VARCHAR(80) NOT NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`archived_at\` DATETIME(3) NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_safety_rule_sets_key_version\` (\`key\`, \`version\`),
        KEY \`idx_safety_rule_sets_resolution\` (\`status\`, \`effective_from\`, \`effective_until\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
    await queryRunner.query(`
      CREATE TABLE \`safety_rules\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`safety_rule_set_id\` BIGINT UNSIGNED NOT NULL,
        \`code\` VARCHAR(120) NOT NULL,
        \`type\` ENUM('HARD_BLOCKER', 'NON_BLOCKING', 'DATA_QUALITY', 'SCORE_PENALTY') NOT NULL,
        \`category\` ENUM('RESTRICTED_ZONE', 'WEATHER', 'TERRAIN', 'BATTERY', 'DATA_QUALITY', 'SYSTEM') NOT NULL,
        \`severity\` ENUM('INFO', 'WARNING', 'CRITICAL') NOT NULL,
        \`is_blocker\` TINYINT(1) NOT NULL,
        \`evaluation_order\` INT UNSIGNED NOT NULL,
        \`enabled\` TINYINT(1) NOT NULL DEFAULT 1,
        \`reason_code\` VARCHAR(120) NOT NULL,
        \`message\` VARCHAR(300) NOT NULL,
        \`recommendation\` VARCHAR(400) NOT NULL,
        \`condition_config\` JSON NOT NULL,
        \`evidence_required\` JSON NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_safety_rules_rule_set_code\` (\`safety_rule_set_id\`, \`code\`),
        KEY \`idx_safety_rules_evaluation\` (\`safety_rule_set_id\`, \`enabled\`, \`evaluation_order\`),
        CONSTRAINT \`fk_safety_rules_rule_set\` FOREIGN KEY (\`safety_rule_set_id\`) REFERENCES \`safety_rule_sets\` (\`id\`) ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        ADD COLUMN \`safety_rule_set_id\` BIGINT UNSIGNED NULL AFTER \`rule_version\`,
        ADD COLUMN \`safety_rule_set_hash\` CHAR(64) NULL AFTER \`safety_rule_set_id\`,
        ADD COLUMN \`safety_rule_resolved_at\` DATETIME(3) NULL AFTER \`safety_rule_set_hash\`,
        ADD KEY \`idx_flight_analyses_safety_rule_set_id\` (\`safety_rule_set_id\`),
        ADD CONSTRAINT \`fk_flight_analyses_safety_rule_set\` FOREIGN KEY (\`safety_rule_set_id\`) REFERENCES \`safety_rule_sets\` (\`id\`) ON DELETE RESTRICT ON UPDATE RESTRICT
    `);
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        MODIFY COLUMN \`progress_stage\` ENUM(
          'QUEUED', 'SNAPSHOT_VALIDATION', 'ROUTE_PREPARATION', 'RESTRICTED_ZONE_ANALYSIS',
          'WEATHER_DATA_COLLECTION', 'WEATHER_EVALUATION', 'TERRAIN_DATA_COLLECTION',
          'TERRAIN_EVALUATION', 'BATTERY_ESTIMATION', 'HARD_RULE_EVALUATION',
          'SEGMENT_PROCESSING', 'FINALIZING', 'COMPLETED', 'FAILED'
        ) NOT NULL
    `);
    await queryRunner.query(`
      CREATE TABLE \`analysis_safety_evaluations\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`flight_analysis_id\` BIGINT UNSIGNED NOT NULL,
        \`safety_rule_set_id\` BIGINT UNSIGNED NOT NULL,
        \`rule_set_version\` VARCHAR(80) NOT NULL,
        \`rule_set_hash\` CHAR(64) NOT NULL,
        \`status\` ENUM('COMPLETED', 'FAILED') NOT NULL,
        \`has_blockers\` TINYINT(1) NOT NULL DEFAULT 0,
        \`blocker_count\` INT UNSIGNED NOT NULL DEFAULT 0,
        \`matched_rule_count\` INT UNSIGNED NOT NULL DEFAULT 0,
        \`unresolved_count\` INT UNSIGNED NOT NULL DEFAULT 0,
        \`provider_coverage\` JSON NOT NULL,
        \`engine_version\` VARCHAR(80) NOT NULL,
        \`failure_code\` VARCHAR(100) NULL,
        \`evaluated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_analysis_safety_evaluations_analysis\` (\`flight_analysis_id\`),
        CONSTRAINT \`fk_analysis_safety_evaluations_analysis\` FOREIGN KEY (\`flight_analysis_id\`) REFERENCES \`flight_analyses\` (\`id\`) ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`fk_analysis_safety_evaluations_rule_set\` FOREIGN KEY (\`safety_rule_set_id\`) REFERENCES \`safety_rule_sets\` (\`id\`) ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
    await queryRunner.query(`
      CREATE TABLE \`analysis_rule_results\` (
        \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`analysis_safety_evaluation_id\` BIGINT UNSIGNED NOT NULL,
        \`safety_rule_id\` BIGINT UNSIGNED NOT NULL,
        \`rule_code\` VARCHAR(120) NOT NULL,
        \`result_key\` CHAR(64) NOT NULL,
        \`matched\` TINYINT(1) NOT NULL,
        \`blocker\` TINYINT(1) NOT NULL,
        \`reason_code\` VARCHAR(120) NULL,
        \`normalized_finding_ref\` CHAR(64) NULL,
        \`source_references\` JSON NOT NULL,
        \`location_metadata\` JSON NULL,
        \`evaluation_metadata\` JSON NOT NULL,
        \`evaluated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_analysis_rule_results_evaluation_key\` (\`analysis_safety_evaluation_id\`, \`result_key\`),
        CONSTRAINT \`fk_analysis_rule_results_evaluation\` FOREIGN KEY (\`analysis_safety_evaluation_id\`) REFERENCES \`analysis_safety_evaluations\` (\`id\`) ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`fk_analysis_rule_results_rule\` FOREIGN KEY (\`safety_rule_id\`) REFERENCES \`safety_rules\` (\`id\`) ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `analysis_rule_results`');
    await queryRunner.query('DROP TABLE `analysis_safety_evaluations`');
    await queryRunner.query(`
      ALTER TABLE \`flight_analyses\`
        MODIFY COLUMN \`progress_stage\` ENUM(
          'QUEUED', 'SNAPSHOT_VALIDATION', 'ROUTE_PREPARATION', 'RESTRICTED_ZONE_ANALYSIS',
          'WEATHER_DATA_COLLECTION', 'WEATHER_EVALUATION', 'TERRAIN_DATA_COLLECTION',
          'TERRAIN_EVALUATION', 'BATTERY_ESTIMATION', 'SEGMENT_PROCESSING', 'FINALIZING', 'COMPLETED', 'FAILED'
        ) NOT NULL,
        DROP FOREIGN KEY \`fk_flight_analyses_safety_rule_set\`,
        DROP KEY \`idx_flight_analyses_safety_rule_set_id\`,
        DROP COLUMN \`safety_rule_resolved_at\`,
        DROP COLUMN \`safety_rule_set_hash\`,
        DROP COLUMN \`safety_rule_set_id\`
    `);
    await queryRunner.query('DROP TABLE `safety_rules`');
    await queryRunner.query('DROP TABLE `safety_rule_sets`');
  }
}
