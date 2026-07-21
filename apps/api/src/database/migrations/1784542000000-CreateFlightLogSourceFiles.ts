import type { MigrationInterface, QueryRunner } from 'typeorm';
export class CreateFlightLogSourceFiles1784542000000 implements MigrationInterface {
  name = 'CreateFlightLogSourceFiles1784542000000';
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE flight_log_source_files (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, flight_log_id BIGINT UNSIGNED NOT NULL, owner_id BIGINT UNSIGNED NOT NULL, storage_bucket VARCHAR(160) NOT NULL, object_key VARCHAR(1024) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, original_filename VARCHAR(255) NOT NULL, sanitized_filename VARCHAR(255) NOT NULL, content_type VARCHAR(120) NOT NULL, file_size_bytes BIGINT UNSIGNED NOT NULL, checksum_algorithm VARCHAR(20) NOT NULL, checksum CHAR(64) NOT NULL, csv_schema_version VARCHAR(80) NOT NULL, storage_status ENUM('PENDING','STORED','VALIDATED','REJECTED','ORPHANED') NOT NULL, stored_at DATETIME(3) NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), PRIMARY KEY (id), UNIQUE KEY uq_flight_log_source_files_object_key (object_key), KEY idx_flight_log_source_files_owner_status (owner_id, storage_status), KEY idx_flight_log_source_files_flight_log_id (flight_log_id), CONSTRAINT fk_flight_log_source_files_log FOREIGN KEY (flight_log_id) REFERENCES flight_logs (id) ON DELETE RESTRICT ON UPDATE RESTRICT, CONSTRAINT fk_flight_log_source_files_owner FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE RESTRICT, CONSTRAINT chk_flight_log_source_files_size CHECK (file_size_bytes >= 0)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    );
  }
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE flight_log_source_files');
  }
}
