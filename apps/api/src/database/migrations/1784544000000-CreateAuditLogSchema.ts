import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAuditLogSchema1784544000000 implements MigrationInterface {
  name = 'CreateAuditLogSchema1784544000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE audit_logs (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      actor_user_id BIGINT UNSIGNED NOT NULL,
      actor_role ENUM('USER','ADMIN') NOT NULL,
      actor_status ENUM('ACTIVE','LOCKED','ARCHIVED') NOT NULL,
      actor_identifier VARCHAR(320) NOT NULL,
      action ENUM('USER_STATUS_CHANGED','DRONE_MODEL_CREATED','DRONE_MODEL_VERSION_PUBLISHED','DRONE_MODEL_ARCHIVED','RESTRICTED_ZONE_CREATED','RESTRICTED_ZONE_UPDATED','RESTRICTED_ZONE_ARCHIVED','SAFETY_RULE_DRAFT_CREATED','SAFETY_RULE_VERSION_PUBLISHED','SAFETY_RULE_ARCHIVED') NOT NULL,
      entity_type ENUM('USER','DRONE_MODEL','RESTRICTED_ZONE','SAFETY_RULE') NOT NULL,
      entity_id VARCHAR(80) NOT NULL,
      parent_entity_type ENUM('USER','DRONE_MODEL','RESTRICTED_ZONE','SAFETY_RULE') NULL,
      parent_entity_id VARCHAR(80) NULL,
      before_snapshot JSON NULL,
      after_snapshot JSON NULL,
      changed_fields JSON NOT NULL,
      request_id VARCHAR(128) NULL,
      request_method VARCHAR(8) NULL,
      request_path VARCHAR(512) NULL,
      user_agent VARCHAR(256) NULL,
      client_ip VARCHAR(64) NULL,
      result ENUM('SUCCEEDED','FAILED','DENIED') NOT NULL,
      failure_code VARCHAR(80) NULL,
      metadata_version VARCHAR(40) NOT NULL,
      metadata JSON NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_audit_logs_created_at (created_at),
      KEY idx_audit_logs_actor_user_id (actor_user_id),
      KEY idx_audit_logs_entity (entity_type, entity_id),
      KEY idx_audit_logs_action (action),
      KEY idx_audit_logs_request_id (request_id),
      KEY idx_audit_logs_result (result),
      CONSTRAINT fk_audit_logs_actor FOREIGN KEY (actor_user_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
    await queryRunner.query(`CREATE TRIGGER trg_audit_logs_prevent_update
      BEFORE UPDATE ON audit_logs FOR EACH ROW
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs are append-only'`);
    await queryRunner.query(`CREATE TRIGGER trg_audit_logs_prevent_delete
      BEFORE DELETE ON audit_logs FOR EACH ROW
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs are append-only'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TRIGGER IF EXISTS trg_audit_logs_prevent_delete');
    await queryRunner.query('DROP TRIGGER IF EXISTS trg_audit_logs_prevent_update');
    await queryRunner.query('DROP TABLE audit_logs');
  }
}
