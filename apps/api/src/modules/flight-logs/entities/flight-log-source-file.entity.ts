import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { User } from '@api/modules/users/entities/user.entity';

import {
  FlightLogScanStatus,
  FlightLogScanVerdict,
  FlightLogSourceFileStorageStatus,
} from './flight-log.enums';
import { FlightLog } from './flight-log.entity';

@Entity({ name: 'flight_log_source_files' })
@Index('uq_flight_log_source_files_quarantine_key', ['quarantineObjectKey'], { unique: true })
@Index('uq_flight_log_source_files_trusted_key', ['trustedObjectKey'], { unique: true })
@Index('uq_flight_log_source_files_rejected_key', ['rejectedObjectKey'], { unique: true })
@Index('idx_flight_log_source_files_owner_status', ['ownerId', 'storageStatus'])
@Index('idx_flight_log_source_files_flight_log_id', ['flightLogId'])
@Index('idx_flight_log_source_files_scan_created', ['scanStatus', 'createdAt'])
@Index('idx_flight_log_source_files_scan_completed_id', ['scanStatus', 'scanCompletedAt', 'id'])
@Index('idx_flight_log_source_files_source_sha256', ['sourceFileSha256'])
export class FlightLogSourceFile {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true }) public id!: string;
  @Column({ name: 'flight_log_id', type: 'bigint', unsigned: true }) public flightLogId!: string;
  @Column({ name: 'owner_id', type: 'bigint', unsigned: true }) public ownerId!: string;
  @Column({ name: 'storage_bucket', type: 'varchar', length: 160 }) public storageBucket!: string;
  @Column({
    name: 'quarantine_object_key',
    type: 'varchar',
    length: 1024,
    charset: 'ascii',
    collation: 'ascii_bin',
    nullable: true,
  })
  public quarantineObjectKey!: string | null;
  @Column({
    name: 'trusted_object_key',
    type: 'varchar',
    length: 1024,
    charset: 'ascii',
    collation: 'ascii_bin',
    nullable: true,
  })
  public trustedObjectKey!: string | null;
  @Column({
    name: 'rejected_object_key',
    type: 'varchar',
    length: 1024,
    charset: 'ascii',
    collation: 'ascii_bin',
    nullable: true,
  })
  public rejectedObjectKey!: string | null;
  @Column({ name: 'original_filename', type: 'varchar', length: 255 })
  public originalFilename!: string;
  @Column({ name: 'sanitized_filename', type: 'varchar', length: 255 })
  public sanitizedFilename!: string;
  @Column({ name: 'content_type', type: 'varchar', length: 120 }) public contentType!: string;
  @Column({ name: 'file_size_bytes', type: 'bigint', unsigned: true })
  public fileSizeBytes!: string;
  @Column({ name: 'checksum_algorithm', type: 'varchar', length: 20 })
  public checksumAlgorithm!: string;
  @Column({ type: 'char', length: 64 }) public checksum!: string;
  @Column({ name: 'source_file_sha256', type: 'char', length: 64 })
  public sourceFileSha256!: string;
  @Column({ name: 'csv_schema_version', type: 'varchar', length: 80 })
  public csvSchemaVersion!: string;
  @Column({ name: 'storage_status', type: 'enum', enum: FlightLogSourceFileStorageStatus })
  public storageStatus!: FlightLogSourceFileStorageStatus;
  @Column({ name: 'scan_status', type: 'enum', enum: FlightLogScanStatus })
  public scanStatus!: FlightLogScanStatus;
  @Column({ name: 'scan_provider', type: 'varchar', length: 80, nullable: true })
  public scanProvider!: string | null;
  @Column({ name: 'scan_engine_version', type: 'varchar', length: 80, nullable: true })
  public scanEngineVersion!: string | null;
  @Column({ name: 'scan_signature_version', type: 'varchar', length: 80, nullable: true })
  public scanSignatureVersion!: string | null;
  @Column({ name: 'scan_started_at', type: 'datetime', precision: 3, nullable: true })
  public scanStartedAt!: Date | null;
  @Column({ name: 'scan_completed_at', type: 'datetime', precision: 3, nullable: true })
  public scanCompletedAt!: Date | null;
  @Column({ name: 'scan_attempt_count', type: 'int', unsigned: true, default: 0 })
  public scanAttemptCount!: number;
  @Column({ name: 'scan_verdict', type: 'enum', enum: FlightLogScanVerdict, nullable: true })
  public scanVerdict!: FlightLogScanVerdict | null;
  @Column({ name: 'scan_reason_code', type: 'varchar', length: 80, nullable: true })
  public scanReasonCode!: string | null;
  @Column({ name: 'scan_result_hash', type: 'char', length: 64, nullable: true })
  public scanResultHash!: string | null;
  @Column({ name: 'quarantined_at', type: 'datetime', precision: 3, nullable: true })
  public quarantinedAt!: Date | null;
  @Column({ name: 'promoted_at', type: 'datetime', precision: 3, nullable: true })
  public promotedAt!: Date | null;
  @Column({ name: 'stored_at', type: 'datetime', precision: 3, nullable: true })
  public storedAt!: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 }) public createdAt!: Date;
  @ManyToOne(() => FlightLog, (log) => log.sourceFiles, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'flight_log_id', referencedColumnName: 'id' })
  public flightLog!: FlightLog;
  @ManyToOne(() => User, { onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'owner_id', referencedColumnName: 'id' })
  public owner!: User;

  /** Compatibility view for M11 operational tooling; security-sensitive code uses explicit keys. */
  public get objectKey(): string {
    const key = this.trustedObjectKey ?? this.quarantineObjectKey ?? this.rejectedObjectKey;
    if (key === null) throw new Error('Flight Log source object is no longer retained');
    return key;
  }
}
