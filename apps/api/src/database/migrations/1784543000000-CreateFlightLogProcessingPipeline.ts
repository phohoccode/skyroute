import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateFlightLogProcessingPipeline1784543000000 implements MigrationInterface {
  name = 'CreateFlightLogProcessingPipeline1784543000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE flight_logs ADD processing_revision INT UNSIGNED NOT NULL DEFAULT 1 AFTER validation_summary',
    );
    await queryRunner.query(
      "ALTER TABLE prediction_metrics MODIFY analysis_id BIGINT UNSIGNED NULL, MODIFY metric_status ENUM('PENDING','CALCULATED','UNAVAILABLE','EXCLUDED','UNDEFINED_PERCENTAGE','FAILED') NOT NULL",
    );
    await queryRunner.query(`CREATE TABLE flight_log_processing_runs (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, flight_log_id BIGINT UNSIGNED NOT NULL,
      revision INT UNSIGNED NOT NULL, processing_version VARCHAR(80) NOT NULL,
      status ENUM('VALIDATED','QUEUED','PROCESSING','COMPLETED','FAILED','ENQUEUE_FAILED') NOT NULL,
      job_id VARCHAR(180) NULL, source_file_id BIGINT UNSIGNED NOT NULL, source_checksum CHAR(64) NOT NULL,
      summary JSON NOT NULL, failure_code VARCHAR(80) NULL, started_at DATETIME(3) NULL, completed_at DATETIME(3) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), PRIMARY KEY (id),
      UNIQUE KEY uq_flight_log_processing_runs_log_revision_version (flight_log_id, revision, processing_version),
      KEY idx_flight_log_processing_runs_status (status),
      CONSTRAINT fk_flight_log_processing_runs_log FOREIGN KEY (flight_log_id) REFERENCES flight_logs (id) ON DELETE RESTRICT ON UPDATE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await queryRunner.query(`CREATE TABLE flight_log_samples (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, flight_log_id BIGINT UNSIGNED NOT NULL,
      sequence INT UNSIGNED NOT NULL, source_row_number INT UNSIGNED NOT NULL, timestamp DATETIME(3) NOT NULL,
      latitude DECIMAL(10,7) NOT NULL, longitude DECIMAL(10,7) NOT NULL, altitude_meters DECIMAL(12,3) NOT NULL,
      battery_percent DECIMAL(5,2) NOT NULL, speed_mps DECIMAL(10,3) NULL,
      horizontal_accuracy_meters DECIMAL(10,3) NULL, vertical_accuracy_meters DECIMAL(10,3) NULL,
      satellite_count INT UNSIGNED NULL, flight_mode VARCHAR(80) NULL, is_flying BOOLEAN NULL,
      normalization_version VARCHAR(80) NOT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), PRIMARY KEY (id),
      UNIQUE KEY uq_flight_log_samples_log_sequence_version (flight_log_id, sequence, normalization_version),
      KEY idx_flight_log_samples_log_timestamp (flight_log_id, timestamp),
      CONSTRAINT fk_flight_log_samples_log FOREIGN KEY (flight_log_id) REFERENCES flight_logs (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
      CONSTRAINT chk_flight_log_samples_sequence CHECK (sequence >= 0),
      CONSTRAINT chk_flight_log_samples_battery CHECK (battery_percent BETWEEN 0 AND 100)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE flight_log_samples');
    await queryRunner.query('DROP TABLE flight_log_processing_runs');
    await queryRunner.query(
      "ALTER TABLE prediction_metrics MODIFY analysis_id BIGINT UNSIGNED NOT NULL, MODIFY metric_status ENUM('PENDING','CALCULATED','UNAVAILABLE','EXCLUDED') NOT NULL",
    );
    await queryRunner.query('ALTER TABLE flight_logs DROP COLUMN processing_revision');
  }
}
