import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateFlightLogFoundation1784541000000 implements MigrationInterface {
  name = 'CreateFlightLogFoundation1784541000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE flight_logs (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        owner_id BIGINT UNSIGNED NOT NULL,
        flight_plan_id BIGINT UNSIGNED NOT NULL,
        analysis_id BIGINT UNSIGNED NULL,
        source_type ENUM('MANUAL', 'CSV_UPLOAD') NOT NULL,
        quality_status ENUM('INCOMPLETE', 'INVALID', 'CONFIRMED') NOT NULL,
        quality_reason_code VARCHAR(80) NOT NULL,
        quality_notes TEXT NULL,
        quality_source ENUM('USER', 'VALIDATOR', 'SYSTEM') NOT NULL,
        quality_updated_at DATETIME(3) NOT NULL,
        title VARCHAR(160) NOT NULL,
        started_at DATETIME(3) NOT NULL,
        ended_at DATETIME(3) NULL,
        actual_duration_seconds DECIMAL(14,3) NULL,
        actual_distance_meters DECIMAL(14,3) NULL,
        actual_battery_start_percent DECIMAL(5,2) NULL,
        actual_battery_end_percent DECIMAL(5,2) NULL,
        actual_battery_consumed_percent DECIMAL(5,2) NULL,
        notes TEXT NULL,
        schema_version VARCHAR(80) NOT NULL,
        validation_summary JSON NOT NULL,
        original_file_reference VARCHAR(2048) NULL,
        prediction_selection_source ENUM('EXPLICIT', 'READY_PROVENANCE', 'NONE') NOT NULL,
        prediction_snapshot JSON NULL,
        archived_at DATETIME(3) NULL,
        created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        KEY idx_flight_logs_owner_created_at (owner_id, created_at),
        KEY idx_flight_logs_flight_plan_id (flight_plan_id),
        KEY idx_flight_logs_analysis_id (analysis_id),
        KEY idx_flight_logs_source_quality_status (source_type, quality_status),
        KEY idx_flight_logs_archived_at (archived_at),
        CONSTRAINT fk_flight_logs_owner FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT fk_flight_logs_flight_plan FOREIGN KEY (flight_plan_id) REFERENCES flight_plans (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT fk_flight_logs_analysis FOREIGN KEY (analysis_id) REFERENCES flight_analyses (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT chk_flight_logs_duration_positive CHECK (actual_duration_seconds IS NULL OR actual_duration_seconds > 0),
        CONSTRAINT chk_flight_logs_distance_non_negative CHECK (actual_distance_meters IS NULL OR actual_distance_meters >= 0),
        CONSTRAINT chk_flight_logs_battery_range CHECK ((actual_battery_start_percent IS NULL OR actual_battery_start_percent BETWEEN 0 AND 100) AND (actual_battery_end_percent IS NULL OR actual_battery_end_percent BETWEEN 0 AND 100) AND (actual_battery_consumed_percent IS NULL OR actual_battery_consumed_percent BETWEEN 0 AND 100))
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    await queryRunner.query(`
      CREATE TABLE prediction_metrics (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        flight_log_id BIGINT UNSIGNED NOT NULL,
        analysis_id BIGINT UNSIGNED NOT NULL,
        metric_code ENUM('DISTANCE', 'DURATION', 'BATTERY_CONSUMPTION', 'BATTERY_REMAINING') NOT NULL,
        predicted_value DECIMAL(14,3) NULL,
        actual_value DECIMAL(14,3) NULL,
        absolute_error DECIMAL(14,3) NULL,
        percentage_error DECIMAL(8,3) NULL,
        unit VARCHAR(32) NOT NULL,
        metric_status ENUM('PENDING', 'CALCULATED', 'UNAVAILABLE', 'EXCLUDED') NOT NULL,
        calculation_version VARCHAR(80) NOT NULL,
        quality_eligible BOOLEAN NOT NULL DEFAULT FALSE,
        created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        UNIQUE KEY uq_prediction_metrics_log_code_calculation_version (flight_log_id, metric_code, calculation_version),
        KEY idx_prediction_metrics_analysis_id (analysis_id),
        CONSTRAINT fk_prediction_metrics_flight_log FOREIGN KEY (flight_log_id) REFERENCES flight_logs (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT fk_prediction_metrics_analysis FOREIGN KEY (analysis_id) REFERENCES flight_analyses (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT chk_prediction_metrics_absolute_error_non_negative CHECK (absolute_error IS NULL OR absolute_error >= 0)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE prediction_metrics');
    await queryRunner.query('DROP TABLE flight_logs');
  }
}
