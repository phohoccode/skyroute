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

import { FlightLogSourceFileStorageStatus } from './flight-log.enums';
import { FlightLog } from './flight-log.entity';

@Entity({ name: 'flight_log_source_files' })
@Index('uq_flight_log_source_files_object_key', ['objectKey'], { unique: true })
@Index('idx_flight_log_source_files_owner_status', ['ownerId', 'storageStatus'])
@Index('idx_flight_log_source_files_flight_log_id', ['flightLogId'])
export class FlightLogSourceFile {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true }) public id!: string;
  @Column({ name: 'flight_log_id', type: 'bigint', unsigned: true }) public flightLogId!: string;
  @Column({ name: 'owner_id', type: 'bigint', unsigned: true }) public ownerId!: string;
  @Column({ name: 'storage_bucket', type: 'varchar', length: 160 }) public storageBucket!: string;
  @Column({
    name: 'object_key',
    type: 'varchar',
    length: 1024,
    charset: 'ascii',
    collation: 'ascii_bin',
  })
  public objectKey!: string;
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
  @Column({ name: 'csv_schema_version', type: 'varchar', length: 80 })
  public csvSchemaVersion!: string;
  @Column({ name: 'storage_status', type: 'enum', enum: FlightLogSourceFileStorageStatus })
  public storageStatus!: FlightLogSourceFileStorageStatus;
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
}
