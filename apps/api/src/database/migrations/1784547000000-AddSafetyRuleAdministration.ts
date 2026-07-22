import type { MigrationInterface, QueryRunner } from 'typeorm';

const expandedAuditActions =
  "ENUM('USER_STATUS_CHANGED','USER_LOCKED','USER_UNLOCKED','USER_ARCHIVED','DRONE_MODEL_CREATED','DRONE_MODEL_DRAFT_CREATED','DRONE_MODEL_DRAFT_UPDATED','DRONE_MODEL_VERSION_CREATED','DRONE_MODEL_VERSION_PUBLISHED','DRONE_MODEL_ARCHIVED','RESTRICTED_ZONE_CREATED','RESTRICTED_ZONE_UPDATED','RESTRICTED_ZONE_DRAFT_CREATED','RESTRICTED_ZONE_DRAFT_UPDATED','RESTRICTED_ZONE_PUBLISHED','RESTRICTED_ZONE_VERSION_CREATED','RESTRICTED_ZONE_ARCHIVED','RESTRICTED_ZONE_IMPORTED','SAFETY_RULE_DRAFT_CREATED','SAFETY_RULE_DRAFT_UPDATED','SAFETY_RULE_VERSION_CREATED','SAFETY_RULE_PUBLISHED','SAFETY_RULE_VERSION_PUBLISHED','SAFETY_RULE_ARCHIVED')";

const previousAuditActions =
  "ENUM('USER_STATUS_CHANGED','USER_LOCKED','USER_UNLOCKED','USER_ARCHIVED','DRONE_MODEL_CREATED','DRONE_MODEL_DRAFT_CREATED','DRONE_MODEL_DRAFT_UPDATED','DRONE_MODEL_VERSION_CREATED','DRONE_MODEL_VERSION_PUBLISHED','DRONE_MODEL_ARCHIVED','RESTRICTED_ZONE_CREATED','RESTRICTED_ZONE_UPDATED','RESTRICTED_ZONE_DRAFT_CREATED','RESTRICTED_ZONE_DRAFT_UPDATED','RESTRICTED_ZONE_PUBLISHED','RESTRICTED_ZONE_VERSION_CREATED','RESTRICTED_ZONE_ARCHIVED','RESTRICTED_ZONE_IMPORTED','SAFETY_RULE_DRAFT_CREATED','SAFETY_RULE_VERSION_PUBLISHED','SAFETY_RULE_ARCHIVED')";

export class AddSafetyRuleAdministration1784547000000 implements MigrationInterface {
  name = 'AddSafetyRuleAdministration1784547000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE safety_rule_sets
        ADD COLUMN canonical_config JSON NULL AFTER config_hash,
        ADD COLUMN policy_config JSON NULL AFTER canonical_config,
        ADD COLUMN score_formula_version VARCHAR(80) NOT NULL DEFAULT 'safety-score-mvp-v1' AFTER policy_config,
        ADD COLUMN confidence_policy_version VARCHAR(80) NOT NULL DEFAULT 'safety-confidence-mvp-v1' AFTER score_formula_version,
        ADD COLUMN status_policy_version VARCHAR(80) NOT NULL DEFAULT 'safety-status-policy-mvp-v1' AFTER confidence_policy_version,
        ADD COLUMN revision INT UNSIGNED NOT NULL DEFAULT 1 AFTER status_policy_version,
        ADD COLUMN updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) AFTER created_at
    `);
    await queryRunner.query(`
      UPDATE safety_rule_sets
      SET policy_config = JSON_OBJECT(
        'baseScore', 100,
        'categoryCaps', JSON_OBJECT(
          'BATTERY', 15, 'DATA_QUALITY', 15, 'RESTRICTED_ZONE', 35,
          'SYSTEM', 15, 'TERRAIN', 30, 'WEATHER', 35
        ),
        'minimumConfidence', 80,
        'minimumScore', 80
      ),
      canonical_config = JSON_OBJECT(
        'configHash', config_hash,
        'schemaVersion', schema_version,
        'source', source,
        'version', version,
        'snapshotVersion', 'legacy-m10-v1'
      )
    `);
    await queryRunner.query(`
      ALTER TABLE safety_rule_sets
        MODIFY canonical_config JSON NOT NULL,
        MODIFY policy_config JSON NOT NULL,
        ADD CONSTRAINT chk_safety_rule_sets_revision CHECK (revision > 0),
        ADD CONSTRAINT chk_safety_rule_sets_effective_window CHECK (effective_until IS NULL OR effective_until > effective_from),
        ADD CONSTRAINT chk_safety_rule_sets_lifecycle CHECK (
          (status = 'DRAFT' AND published_at IS NULL AND archived_at IS NULL) OR
          (status = 'PUBLISHED' AND published_at IS NOT NULL AND archived_at IS NULL) OR
          (status = 'ARCHIVED' AND archived_at IS NOT NULL)
        )
    `);
    await queryRunner.query(
      `ALTER TABLE audit_logs MODIFY action ${expandedAuditActions} NOT NULL`,
    );
    await queryRunner.query(
      "ALTER TABLE audit_logs MODIFY entity_type ENUM('USER','DRONE_MODEL','RESTRICTED_ZONE','SAFETY_RULE','SAFETY_RULE_SET') NOT NULL, MODIFY parent_entity_type ENUM('USER','DRONE_MODEL','RESTRICTED_ZONE','SAFETY_RULE','SAFETY_RULE_SET') NULL",
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "ALTER TABLE audit_logs MODIFY entity_type ENUM('USER','DRONE_MODEL','RESTRICTED_ZONE','SAFETY_RULE') NOT NULL, MODIFY parent_entity_type ENUM('USER','DRONE_MODEL','RESTRICTED_ZONE','SAFETY_RULE') NULL",
    );
    await queryRunner.query(
      `ALTER TABLE audit_logs MODIFY action ${previousAuditActions} NOT NULL`,
    );
    await queryRunner.query(`
      ALTER TABLE safety_rule_sets
        DROP CHECK chk_safety_rule_sets_lifecycle,
        DROP CHECK chk_safety_rule_sets_effective_window,
        DROP CHECK chk_safety_rule_sets_revision,
        DROP COLUMN updated_at,
        DROP COLUMN revision,
        DROP COLUMN status_policy_version,
        DROP COLUMN confidence_policy_version,
        DROP COLUMN score_formula_version,
        DROP COLUMN policy_config,
        DROP COLUMN canonical_config
    `);
  }
}
