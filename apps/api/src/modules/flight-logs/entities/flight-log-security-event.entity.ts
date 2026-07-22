import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import {
  FlightLogScanStatus,
  FlightLogSecurityActorType,
  FlightLogSecurityEventType,
} from './flight-log.enums';

@Entity({ name: 'flight_log_security_events' })
@Index('idx_flight_log_security_events_source_created', ['sourceFileId', 'createdAt'])
@Index('idx_flight_log_security_events_log_created', ['flightLogId', 'createdAt'])
export class FlightLogSecurityEvent {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true }) public id!: string;
  @Column({ name: 'source_file_id', type: 'bigint', unsigned: true }) public sourceFileId!: string;
  @Column({ name: 'flight_log_id', type: 'bigint', unsigned: true }) public flightLogId!: string;
  @Column({ name: 'owner_id', type: 'bigint', unsigned: true }) public ownerId!: string;
  @Column({ name: 'actor_type', type: 'enum', enum: FlightLogSecurityActorType })
  public actorType!: FlightLogSecurityActorType;
  @Column({ name: 'actor_user_id', type: 'bigint', unsigned: true, nullable: true })
  public actorUserId!: string | null;
  @Column({ name: 'event_type', type: 'enum', enum: FlightLogSecurityEventType })
  public eventType!: FlightLogSecurityEventType;
  @Column({ name: 'from_status', type: 'enum', enum: FlightLogScanStatus, nullable: true })
  public fromStatus!: FlightLogScanStatus | null;
  @Column({ name: 'to_status', type: 'enum', enum: FlightLogScanStatus })
  public toStatus!: FlightLogScanStatus;
  @Column({ name: 'correlation_id', type: 'varchar', length: 128, nullable: true })
  public correlationId!: string | null;
  @Column({ type: 'json' }) public summary!: Readonly<Record<string, unknown>>;
  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 }) public createdAt!: Date;
}
