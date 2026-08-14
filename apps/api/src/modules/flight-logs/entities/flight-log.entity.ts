import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';
import { User } from '@api/modules/users/entities/user.entity';

import {
  FlightLogQualitySource,
  FlightLogQualityStatus,
  FlightLogSourceType,
  PredictionSelectionSource,
} from './flight-log.enums';
import { PredictionMetric } from './prediction-metric.entity';
import { FlightLogSourceFile } from './flight-log-source-file.entity';
import { FlightLogProcessingRun } from './flight-log-processing-run.entity';

export type FlightLogValidationSummary = Readonly<Record<string, unknown>>;

export type PredictionReferenceSnapshot = Readonly<{
  analysisCompletedAt: string | null;
  analysisId: string;
  batteryFormulaVersion: string | null;
  inputHash: string;
  predictedBatteryConsumptionPercent: string | null;
  predictedBatteryRemainingPercent: string | null;
  predictedDistanceMeters: string | null;
  predictedDurationSeconds: string | null;
  routeVersion: number;
  ruleVersion: string;
  version: 'flight-log-prediction-mvp-v1';
}>;

@Entity({ name: 'flight_logs' })
@Index('idx_flight_logs_owner_created_at', ['ownerId', 'createdAt'])
@Index('idx_flight_logs_owner_archived_created_id', ['ownerId', 'archivedAt', 'createdAt', 'id'])
@Index('idx_flight_logs_owner_quality_created_id', ['ownerId', 'qualityStatus', 'createdAt', 'id'])
@Index('idx_flight_logs_owner_plan_created_id', ['ownerId', 'flightPlanId', 'createdAt', 'id'])
@Index('idx_flight_logs_flight_plan_id', ['flightPlanId'])
@Index('idx_flight_logs_plan_quality_archived', ['flightPlanId', 'qualityStatus', 'archivedAt'])
@Index('idx_flight_logs_analysis_id', ['analysisId'])
@Index('idx_flight_logs_source_quality_status', ['sourceType', 'qualityStatus'])
@Index('idx_flight_logs_archived_at', ['archivedAt'])
export class FlightLog {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'owner_id', type: 'bigint', unsigned: true })
  public ownerId!: string;

  @Column({ name: 'flight_plan_id', type: 'bigint', unsigned: true })
  public flightPlanId!: string;

  @Column({ name: 'analysis_id', type: 'bigint', unsigned: true, nullable: true })
  public analysisId!: string | null;

  @Column({ name: 'source_type', type: 'enum', enum: FlightLogSourceType })
  public sourceType!: FlightLogSourceType;

  @Column({ name: 'quality_status', type: 'enum', enum: FlightLogQualityStatus })
  public qualityStatus!: FlightLogQualityStatus;

  @Column({ name: 'quality_reason_code', type: 'varchar', length: 80 })
  public qualityReasonCode!: string;

  @Column({ name: 'quality_notes', type: 'text', nullable: true })
  public qualityNotes!: string | null;

  @Column({ name: 'quality_source', type: 'enum', enum: FlightLogQualitySource })
  public qualitySource!: FlightLogQualitySource;

  @Column({ name: 'quality_updated_at', type: 'datetime', precision: 3 })
  public qualityUpdatedAt!: Date;

  @Column({ type: 'varchar', length: 160 })
  public title!: string;

  @Column({ name: 'started_at', type: 'datetime', precision: 3 })
  public startedAt!: Date;

  @Column({ name: 'ended_at', type: 'datetime', precision: 3, nullable: true })
  public endedAt!: Date | null;

  @Column({
    name: 'actual_duration_seconds',
    type: 'decimal',
    precision: 14,
    scale: 3,
    nullable: true,
  })
  public actualDurationSeconds!: string | null;

  @Column({
    name: 'actual_distance_meters',
    type: 'decimal',
    precision: 14,
    scale: 3,
    nullable: true,
  })
  public actualDistanceMeters!: string | null;

  @Column({
    name: 'actual_battery_start_percent',
    type: 'decimal',
    precision: 5,
    scale: 2,
    nullable: true,
  })
  public actualBatteryStartPercent!: string | null;

  @Column({
    name: 'actual_battery_end_percent',
    type: 'decimal',
    precision: 5,
    scale: 2,
    nullable: true,
  })
  public actualBatteryEndPercent!: string | null;

  @Column({
    name: 'actual_battery_consumed_percent',
    type: 'decimal',
    precision: 5,
    scale: 2,
    nullable: true,
  })
  public actualBatteryConsumedPercent!: string | null;

  @Column({ type: 'text', nullable: true })
  public notes!: string | null;

  @Column({ name: 'schema_version', type: 'varchar', length: 80 })
  public schemaVersion!: string;

  @Column({ name: 'validation_summary', type: 'json' })
  public validationSummary!: FlightLogValidationSummary;

  @Column({ name: 'processing_revision', type: 'int', unsigned: true, default: 1 })
  public processingRevision!: number;

  @Column({ name: 'original_file_reference', type: 'varchar', length: 2048, nullable: true })
  public originalFileReference!: string | null;

  @Column({ name: 'prediction_selection_source', type: 'enum', enum: PredictionSelectionSource })
  public predictionSelectionSource!: PredictionSelectionSource;

  @Column({ name: 'prediction_snapshot', type: 'json', nullable: true })
  public predictionSnapshot!: PredictionReferenceSnapshot | null;

  @Column({ name: 'archived_at', type: 'datetime', precision: 3, nullable: true })
  public archivedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  public updatedAt!: Date;

  @ManyToOne(() => User, (user) => user.flightLogs, { onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'owner_id', referencedColumnName: 'id' })
  public owner!: User;

  @ManyToOne(() => FlightPlan, (flightPlan) => flightPlan.flightLogs, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'flight_plan_id', referencedColumnName: 'id' })
  public flightPlan!: FlightPlan;

  @ManyToOne(() => FlightAnalysis, (analysis) => analysis.flightLogs, {
    nullable: true,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'analysis_id', referencedColumnName: 'id' })
  public analysis!: FlightAnalysis | null;

  @OneToMany(() => PredictionMetric, (metric) => metric.flightLog)
  public predictionMetrics!: PredictionMetric[];

  @OneToMany(() => FlightLogSourceFile, (sourceFile) => sourceFile.flightLog)
  public sourceFiles!: FlightLogSourceFile[];

  @OneToMany(() => FlightLogProcessingRun, (run) => run.flightLog)
  public processingRuns!: FlightLogProcessingRun[];
}
