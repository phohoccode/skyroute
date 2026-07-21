import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { FlightLog } from './flight-log.entity';

@Entity({ name: 'flight_log_samples' })
@Index(
  'uq_flight_log_samples_log_sequence_version',
  ['flightLogId', 'sequence', 'normalizationVersion'],
  {
    unique: true,
  },
)
@Index('idx_flight_log_samples_log_timestamp', ['flightLogId', 'timestamp'])
export class FlightLogSample {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true }) public id!: string;
  @Column({ name: 'flight_log_id', type: 'bigint', unsigned: true }) public flightLogId!: string;
  @Column({ type: 'int', unsigned: true }) public sequence!: number;
  @Column({ name: 'source_row_number', type: 'int', unsigned: true })
  public sourceRowNumber!: number;
  @Column({ type: 'datetime', precision: 3 }) public timestamp!: Date;
  @Column({ type: 'decimal', precision: 10, scale: 7 }) public latitude!: string;
  @Column({ type: 'decimal', precision: 10, scale: 7 }) public longitude!: string;
  @Column({ name: 'altitude_meters', type: 'decimal', precision: 12, scale: 3 })
  public altitudeMeters!: string;
  @Column({ name: 'battery_percent', type: 'decimal', precision: 5, scale: 2 })
  public batteryPercent!: string;
  @Column({ name: 'speed_mps', type: 'decimal', precision: 10, scale: 3, nullable: true })
  public speedMps!: string | null;
  @Column({
    name: 'horizontal_accuracy_meters',
    type: 'decimal',
    precision: 10,
    scale: 3,
    nullable: true,
  })
  public horizontalAccuracyMeters!: string | null;
  @Column({
    name: 'vertical_accuracy_meters',
    type: 'decimal',
    precision: 10,
    scale: 3,
    nullable: true,
  })
  public verticalAccuracyMeters!: string | null;
  @Column({ name: 'satellite_count', type: 'int', unsigned: true, nullable: true })
  public satelliteCount!: number | null;
  @Column({ name: 'flight_mode', type: 'varchar', length: 80, nullable: true }) public flightMode!:
    string | null;
  @Column({ name: 'is_flying', type: 'boolean', nullable: true }) public isFlying!: boolean | null;
  @Column({ name: 'normalization_version', type: 'varchar', length: 80 })
  public normalizationVersion!: string;
  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 }) public createdAt!: Date;
  @ManyToOne(() => FlightLog, { onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'flight_log_id', referencedColumnName: 'id' })
  public flightLog!: FlightLog;
}
