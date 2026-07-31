import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  OneToOne,
  UpdateDateColumn,
} from 'typeorm';

import type {
  AnalysisExecutionCapabilities,
  AnalysisInputSnapshot,
} from '@api/modules/analyses/analysis-snapshot.contract';
import { FlightPlan } from '@api/modules/flight-plans/entities/flight-plan.entity';

import { AnalysisProviderSnapshot } from './analysis-provider-snapshot.entity';
import { AnalysisSegment } from './analysis-segment.entity';
import { AnalysisWeatherSnapshot } from './analysis-weather-snapshot.entity';
import { AnalysisTerrainSample } from './analysis-terrain-sample.entity';
import { AnalysisProgressStage, FlightAnalysisStatus } from './analysis.enums';
import { RiskFinding } from './risk-finding.entity';
import { AnalysisBatteryEstimate } from '@api/modules/battery-estimation/entities/analysis-battery-estimate.entity';
import { AnalysisBatteryTimelinePoint } from '@api/modules/battery-estimation/entities/analysis-battery-timeline-point.entity';
import { SafetyRuleSet } from '@api/modules/safety-rules/entities/safety-rule-set.entity';
import { FlightLog } from '@api/modules/flight-logs/entities/flight-log.entity';

@Entity({ name: 'flight_analyses' })
@Index('idx_flight_analyses_flight_plan_id_created_at', ['flightPlanId', 'createdAt'])
@Index('idx_flight_analyses_status', ['status'])
@Index('idx_flight_analyses_input_hash', ['inputHash'])
@Index('idx_flight_analyses_flight_plan_status_created_at', ['flightPlanId', 'status', 'createdAt'])
@Index('uq_flight_analyses_idempotency_key', ['idempotencyKey'], { unique: true })
@Index('uq_flight_analyses_job_id', ['jobId'], { unique: true })
export class FlightAnalysis {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'flight_plan_id', type: 'bigint', unsigned: true })
  public flightPlanId!: string;

  @Column({ name: 'retry_of_analysis_id', type: 'bigint', unsigned: true, nullable: true })
  public retryOfAnalysisId!: string | null;

  @Column({ name: 'attempt_number', type: 'int', unsigned: true, default: 1 })
  public attemptNumber!: number;

  @Column({ name: 'lifecycle_version', type: 'int', unsigned: true, default: 0 })
  public lifecycleVersion!: number;

  @Column({ type: 'enum', enum: FlightAnalysisStatus, default: FlightAnalysisStatus.QUEUED })
  public status!: FlightAnalysisStatus;

  @Column({ name: 'route_version', type: 'int', unsigned: true })
  public routeVersion!: number;

  @Column({ name: 'input_hash', type: 'char', length: 64 })
  public inputHash!: string;

  @Column({ name: 'idempotency_key', type: 'char', length: 64 })
  public idempotencyKey!: string;

  @Column({ name: 'job_id', type: 'varchar', length: 80, nullable: true })
  public jobId!: string | null;

  @Column({ name: 'job_contract_version', type: 'varchar', length: 32 })
  public jobContractVersion!: string;

  @Column({ name: 'rule_version', type: 'varchar', length: 80 })
  public ruleVersion!: string;

  @Column({ name: 'safety_rule_set_id', type: 'bigint', unsigned: true, nullable: true })
  public safetyRuleSetId!: string | null;

  @Column({ name: 'safety_rule_set_hash', type: 'char', length: 64, nullable: true })
  public safetyRuleSetHash!: string | null;

  @Column({ name: 'safety_rule_resolved_at', type: 'datetime', precision: 3, nullable: true })
  public safetyRuleResolvedAt!: Date | null;

  @Column({ name: 'route_calculation_version', type: 'varchar', length: 80 })
  public routeCalculationVersion!: string;

  @Column({ name: 'input_snapshot', type: 'json' })
  public inputSnapshot!: AnalysisInputSnapshot;

  @Column({ name: 'execution_capabilities', type: 'json', nullable: true })
  public executionCapabilities!: AnalysisExecutionCapabilities | null;

  @Column({ name: 'progress_percent', type: 'tinyint', unsigned: true, default: 0 })
  public progressPercent!: number;

  @Column({ name: 'progress_stage', type: 'enum', enum: AnalysisProgressStage })
  public progressStage!: AnalysisProgressStage;

  @Column({ name: 'attempt_count', type: 'int', unsigned: true, default: 0 })
  public attemptCount!: number;

  @Column({ name: 'queued_at', type: 'datetime', precision: 3 })
  public queuedAt!: Date;

  @Column({ name: 'started_at', type: 'datetime', precision: 3, nullable: true })
  public startedAt!: Date | null;

  @Column({ name: 'completed_at', type: 'datetime', precision: 3, nullable: true })
  public completedAt!: Date | null;

  @Column({ name: 'failed_at', type: 'datetime', precision: 3, nullable: true })
  public failedAt!: Date | null;

  @Column({ name: 'failure_code', type: 'varchar', length: 80, nullable: true })
  public failureCode!: string | null;

  @Column({ name: 'failure_message', type: 'varchar', length: 500, nullable: true })
  public failureMessage!: string | null;

  @Column({ name: 'failed_stage', type: 'varchar', length: 80, nullable: true })
  public failedStage!: string | null;

  @Column({ name: 'failure_retryable', type: 'boolean', nullable: true })
  public failureRetryable!: boolean | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  public updatedAt!: Date;

  @ManyToOne(() => FlightPlan, (flightPlan) => flightPlan.analyses, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'flight_plan_id', referencedColumnName: 'id' })
  public flightPlan!: FlightPlan;

  @ManyToOne(() => FlightAnalysis, (analysis) => analysis.retries, {
    nullable: true,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'retry_of_analysis_id', referencedColumnName: 'id' })
  public retryOfAnalysis!: FlightAnalysis | null;

  @OneToMany(() => FlightAnalysis, (analysis) => analysis.retryOfAnalysis)
  public retries!: FlightAnalysis[];

  @OneToMany(() => AnalysisSegment, (segment) => segment.flightAnalysis)
  public segments!: AnalysisSegment[];

  @OneToMany(() => RiskFinding, (finding) => finding.flightAnalysis)
  public findings!: RiskFinding[];

  @OneToMany(() => AnalysisProviderSnapshot, (providerSnapshot) => providerSnapshot.flightAnalysis)
  public providerSnapshots!: AnalysisProviderSnapshot[];

  @OneToMany(() => AnalysisWeatherSnapshot, (weatherSnapshot) => weatherSnapshot.flightAnalysis)
  public weatherSnapshots!: AnalysisWeatherSnapshot[];

  @OneToMany(() => AnalysisTerrainSample, (sample) => sample.flightAnalysis)
  public terrainSamples!: AnalysisTerrainSample[];

  @OneToMany(() => AnalysisBatteryTimelinePoint, (point) => point.flightAnalysis)
  public batteryTimelinePoints!: AnalysisBatteryTimelinePoint[];

  @OneToOne(() => AnalysisBatteryEstimate, (estimate) => estimate.flightAnalysis)
  public batteryEstimate!: AnalysisBatteryEstimate | null;

  @ManyToOne(() => SafetyRuleSet, { nullable: true, onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'safety_rule_set_id', referencedColumnName: 'id' })
  public safetyRuleSet!: SafetyRuleSet | null;

  @OneToMany(() => FlightLog, (flightLog) => flightLog.analysis)
  public flightLogs!: FlightLog[];
}
