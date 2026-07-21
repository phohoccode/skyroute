import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';

import { PredictionMetricCode, PredictionMetricStatus } from './flight-log.enums';
import { FlightLog } from './flight-log.entity';

@Entity({ name: 'prediction_metrics' })
@Index(
  'uq_prediction_metrics_log_code_calculation_version',
  ['flightLogId', 'metricCode', 'calculationVersion'],
  { unique: true },
)
@Index('idx_prediction_metrics_analysis_id', ['analysisId'])
export class PredictionMetric {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'flight_log_id', type: 'bigint', unsigned: true })
  public flightLogId!: string;

  @Column({ name: 'analysis_id', type: 'bigint', unsigned: true, nullable: true })
  public analysisId!: string | null;

  @Column({ name: 'metric_code', type: 'enum', enum: PredictionMetricCode })
  public metricCode!: PredictionMetricCode;

  @Column({ name: 'predicted_value', type: 'decimal', precision: 14, scale: 3, nullable: true })
  public predictedValue!: string | null;

  @Column({ name: 'actual_value', type: 'decimal', precision: 14, scale: 3, nullable: true })
  public actualValue!: string | null;

  @Column({ name: 'absolute_error', type: 'decimal', precision: 14, scale: 3, nullable: true })
  public absoluteError!: string | null;

  @Column({ name: 'percentage_error', type: 'decimal', precision: 8, scale: 3, nullable: true })
  public percentageError!: string | null;

  @Column({ type: 'varchar', length: 32 })
  public unit!: string;

  @Column({ name: 'metric_status', type: 'enum', enum: PredictionMetricStatus })
  public metricStatus!: PredictionMetricStatus;

  @Column({ name: 'calculation_version', type: 'varchar', length: 80 })
  public calculationVersion!: string;

  @Column({ name: 'quality_eligible', type: 'boolean', default: false })
  public qualityEligible!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @ManyToOne(() => FlightLog, (flightLog) => flightLog.predictionMetrics, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'flight_log_id', referencedColumnName: 'id' })
  public flightLog!: FlightLog;

  @ManyToOne(() => FlightAnalysis, { onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'analysis_id', referencedColumnName: 'id' })
  public analysis!: FlightAnalysis | null;
}
