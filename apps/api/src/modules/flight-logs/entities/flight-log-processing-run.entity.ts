import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { FlightLogProcessingStatus } from './flight-log.enums';
import { FlightLog } from './flight-log.entity';

@Entity({ name: 'flight_log_processing_runs' })
@Index(
  'uq_flight_log_processing_runs_log_revision_version',
  ['flightLogId', 'revision', 'processingVersion'],
  { unique: true },
)
@Index('idx_flight_log_processing_runs_status', ['status'])
export class FlightLogProcessingRun {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true }) public id!: string;
  @Column({ name: 'flight_log_id', type: 'bigint', unsigned: true }) public flightLogId!: string;
  @Column({ type: 'int', unsigned: true }) public revision!: number;
  @Column({ name: 'processing_version', type: 'varchar', length: 80 })
  public processingVersion!: string;
  @Column({ type: 'enum', enum: FlightLogProcessingStatus })
  public status!: FlightLogProcessingStatus;
  @Column({ name: 'job_id', type: 'varchar', length: 180, nullable: true }) public jobId!:
    string | null;
  @Column({ name: 'source_file_id', type: 'bigint', unsigned: true }) public sourceFileId!: string;
  @Column({ name: 'source_checksum', type: 'char', length: 64 }) public sourceChecksum!: string;
  @Column({ name: 'summary', type: 'json' }) public summary!: Readonly<Record<string, unknown>>;
  @Column({ name: 'failure_code', type: 'varchar', length: 80, nullable: true })
  public failureCode!: string | null;
  @Column({ name: 'started_at', type: 'datetime', precision: 3, nullable: true })
  public startedAt!: Date | null;
  @Column({ name: 'completed_at', type: 'datetime', precision: 3, nullable: true })
  public completedAt!: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 }) public createdAt!: Date;
  @ManyToOne(() => FlightLog, (log) => log.processingRuns, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'flight_log_id', referencedColumnName: 'id' })
  public flightLog!: FlightLog;
}
