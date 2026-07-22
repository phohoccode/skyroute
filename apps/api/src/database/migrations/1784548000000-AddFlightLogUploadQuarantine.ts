import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddFlightLogUploadQuarantine1784548000000 implements MigrationInterface {
  public name = 'AddFlightLogUploadQuarantine1784548000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE flight_log_source_files DROP INDEX uq_flight_log_source_files_object_key',
    );
    await queryRunner.query(`ALTER TABLE flight_log_source_files
      CHANGE object_key quarantine_object_key VARCHAR(1024) CHARACTER SET ascii COLLATE ascii_bin NULL,
      ADD trusted_object_key VARCHAR(1024) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER quarantine_object_key,
      ADD rejected_object_key VARCHAR(1024) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER trusted_object_key,
      ADD source_file_sha256 CHAR(64) NULL AFTER checksum,
      MODIFY storage_status ENUM('PENDING','STORED','VALIDATED','REJECTED','ORPHANED','QUARANTINED','TRUSTED') NOT NULL,
      ADD scan_status ENUM('LEGACY_TRUSTED','QUARANTINED','SCAN_QUEUED','SCANNING','CLEAN','INFECTED','SCAN_FAILED') NULL AFTER storage_status,
      ADD scan_provider VARCHAR(80) NULL AFTER scan_status,
      ADD scan_engine_version VARCHAR(80) NULL AFTER scan_provider,
      ADD scan_signature_version VARCHAR(80) NULL AFTER scan_engine_version,
      ADD scan_started_at DATETIME(3) NULL AFTER scan_signature_version,
      ADD scan_completed_at DATETIME(3) NULL AFTER scan_started_at,
      ADD scan_attempt_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER scan_completed_at,
      ADD scan_verdict ENUM('CLEAN','INFECTED','ERROR','TIMEOUT','UNSUPPORTED') NULL AFTER scan_attempt_count,
      ADD scan_reason_code VARCHAR(80) NULL AFTER scan_verdict,
      ADD scan_result_hash CHAR(64) NULL AFTER scan_reason_code,
      ADD quarantined_at DATETIME(3) NULL AFTER scan_result_hash,
      ADD promoted_at DATETIME(3) NULL AFTER quarantined_at`);
    await queryRunner.query(`UPDATE flight_log_source_files
      SET trusted_object_key = quarantine_object_key,
          quarantine_object_key = NULL,
          source_file_sha256 = checksum,
          scan_status = 'LEGACY_TRUSTED',
          scan_reason_code = 'LEGACY_M11_TRUSTED',
          storage_status = 'TRUSTED',
          promoted_at = stored_at`);
    await queryRunner.query(`ALTER TABLE flight_log_source_files
      MODIFY source_file_sha256 CHAR(64) NOT NULL,
      MODIFY scan_status ENUM('LEGACY_TRUSTED','QUARANTINED','SCAN_QUEUED','SCANNING','CLEAN','INFECTED','SCAN_FAILED') NOT NULL,
      ADD UNIQUE KEY uq_flight_log_source_files_quarantine_key (quarantine_object_key),
      ADD UNIQUE KEY uq_flight_log_source_files_trusted_key (trusted_object_key),
      ADD UNIQUE KEY uq_flight_log_source_files_rejected_key (rejected_object_key),
      ADD KEY idx_flight_log_source_files_scan_created (scan_status, created_at),
      ADD KEY idx_flight_log_source_files_source_sha256 (source_file_sha256)`);
    await queryRunner.query(`CREATE TABLE flight_log_security_events (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      source_file_id BIGINT UNSIGNED NOT NULL,
      flight_log_id BIGINT UNSIGNED NOT NULL,
      owner_id BIGINT UNSIGNED NOT NULL,
      actor_type ENUM('USER','SYSTEM') NOT NULL,
      actor_user_id BIGINT UNSIGNED NULL,
      event_type ENUM('FLIGHT_LOG_UPLOAD_QUARANTINED','FLIGHT_LOG_SCAN_CLEAN','FLIGHT_LOG_SCAN_INFECTED','FLIGHT_LOG_SCAN_FAILED','FLIGHT_LOG_FILE_PROMOTED') NOT NULL,
      from_status ENUM('LEGACY_TRUSTED','QUARANTINED','SCAN_QUEUED','SCANNING','CLEAN','INFECTED','SCAN_FAILED') NULL,
      to_status ENUM('LEGACY_TRUSTED','QUARANTINED','SCAN_QUEUED','SCANNING','CLEAN','INFECTED','SCAN_FAILED') NOT NULL,
      correlation_id VARCHAR(128) NULL,
      summary JSON NOT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_flight_log_security_events_source_created (source_file_id, created_at),
      KEY idx_flight_log_security_events_log_created (flight_log_id, created_at),
      CONSTRAINT fk_flight_log_security_events_source FOREIGN KEY (source_file_id) REFERENCES flight_log_source_files (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
      CONSTRAINT fk_flight_log_security_events_log FOREIGN KEY (flight_log_id) REFERENCES flight_logs (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
      CONSTRAINT fk_flight_log_security_events_owner FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
      CONSTRAINT fk_flight_log_security_events_actor FOREIGN KEY (actor_user_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE flight_log_security_events');
    await queryRunner.query(`UPDATE flight_log_source_files
      SET quarantine_object_key = COALESCE(trusted_object_key, quarantine_object_key)`);
    await queryRunner.query(`ALTER TABLE flight_log_source_files
      DROP INDEX idx_flight_log_source_files_source_sha256,
      DROP INDEX idx_flight_log_source_files_scan_created,
      DROP INDEX uq_flight_log_source_files_trusted_key,
      DROP INDEX uq_flight_log_source_files_rejected_key,
      DROP INDEX uq_flight_log_source_files_quarantine_key,
      DROP COLUMN promoted_at,
      DROP COLUMN quarantined_at,
      DROP COLUMN scan_result_hash,
      DROP COLUMN scan_reason_code,
      DROP COLUMN scan_verdict,
      DROP COLUMN scan_attempt_count,
      DROP COLUMN scan_completed_at,
      DROP COLUMN scan_started_at,
      DROP COLUMN scan_signature_version,
      DROP COLUMN scan_engine_version,
      DROP COLUMN scan_provider,
      DROP COLUMN scan_status,
      DROP COLUMN source_file_sha256,
      DROP COLUMN trusted_object_key,
      DROP COLUMN rejected_object_key,
      MODIFY storage_status ENUM('PENDING','STORED','VALIDATED','REJECTED','ORPHANED') NOT NULL,
      CHANGE quarantine_object_key object_key VARCHAR(1024) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      ADD UNIQUE KEY uq_flight_log_source_files_object_key (object_key)`);
  }
}
