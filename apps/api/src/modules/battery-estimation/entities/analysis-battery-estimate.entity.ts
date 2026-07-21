import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';

export enum BatteryEstimateStatus {
  AVAILABLE = 'AVAILABLE',
  UNAVAILABLE = 'UNAVAILABLE',
}

@Entity({ name: 'analysis_battery_estimates' })
@Index('uq_analysis_battery_estimates_flight_analysis_id', ['flightAnalysisId'], { unique: true })
export class AnalysisBatteryEstimate {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'flight_analysis_id', type: 'bigint', unsigned: true })
  public flightAnalysisId!: string;

  @Column({ type: 'enum', enum: BatteryEstimateStatus })
  public status!: BatteryEstimateStatus;

  @Column({ name: 'formula_version', type: 'varchar', length: 80 })
  public formulaVersion!: string;

  @Column({ name: 'factor_config_version', type: 'varchar', length: 80 })
  public factorConfigVersion!: string;

  @Column({ name: 'factor_config_hash', type: 'char', length: 64 })
  public factorConfigHash!: string;

  @Column({ name: 'distribution_strategy_version', type: 'varchar', length: 100 })
  public distributionStrategyVersion!: string;

  @Column({ name: 'basis_type', type: 'varchar', length: 40 })
  public basisType!: string;

  @Column({
    name: 'nominal_flight_time_seconds',
    type: 'decimal',
    precision: 14,
    scale: 6,
    nullable: true,
  })
  public nominalFlightTimeSeconds!: string | null;

  @Column({
    name: 'usable_flight_time_seconds',
    type: 'decimal',
    precision: 14,
    scale: 6,
    nullable: true,
  })
  public usableFlightTimeSeconds!: string | null;

  @Column({
    name: 'nominal_capacity_milliamp_hours',
    type: 'decimal',
    precision: 14,
    scale: 6,
    nullable: true,
  })
  public nominalCapacityMilliampHours!: string | null;

  @Column({
    name: 'usable_capacity_milliamp_hours',
    type: 'decimal',
    precision: 14,
    scale: 6,
    nullable: true,
  })
  public usableCapacityMilliampHours!: string | null;

  @Column({ name: 'total_mission_seconds', type: 'decimal', precision: 14, scale: 6 })
  public totalMissionSeconds!: string;

  @Column({
    name: 'base_consumption_fraction',
    type: 'decimal',
    precision: 18,
    scale: 9,
    nullable: true,
  })
  public baseConsumptionFraction!: string | null;

  @Column({
    name: 'lower_consumption_fraction',
    type: 'decimal',
    precision: 18,
    scale: 9,
    nullable: true,
  })
  public lowerConsumptionFraction!: string | null;

  @Column({
    name: 'expected_consumption_fraction',
    type: 'decimal',
    precision: 18,
    scale: 9,
    nullable: true,
  })
  public expectedConsumptionFraction!: string | null;

  @Column({
    name: 'upper_consumption_fraction',
    type: 'decimal',
    precision: 18,
    scale: 9,
    nullable: true,
  })
  public upperConsumptionFraction!: string | null;

  @Column({
    name: 'lower_final_remaining_fraction',
    type: 'decimal',
    precision: 18,
    scale: 9,
    nullable: true,
  })
  public lowerFinalRemainingFraction!: string | null;

  @Column({
    name: 'expected_final_remaining_fraction',
    type: 'decimal',
    precision: 18,
    scale: 9,
    nullable: true,
  })
  public expectedFinalRemainingFraction!: string | null;

  @Column({
    name: 'upper_final_remaining_fraction',
    type: 'decimal',
    precision: 18,
    scale: 9,
    nullable: true,
  })
  public upperFinalRemainingFraction!: string | null;

  @Column({ name: 'reserve_policy_version', type: 'varchar', length: 80 })
  public reservePolicyVersion!: string;

  @Column({ name: 'reserve_percent', type: 'decimal', precision: 5, scale: 2 })
  public reservePercent!: string;

  @Column({ name: 'reserve_threshold_fraction', type: 'decimal', precision: 8, scale: 6 })
  public reserveThresholdFraction!: string;

  @Column({
    name: 'expected_reserve_margin',
    type: 'decimal',
    precision: 18,
    scale: 9,
    nullable: true,
  })
  public expectedReserveMargin!: string | null;

  @Column({
    name: 'upper_reserve_margin',
    type: 'decimal',
    precision: 18,
    scale: 9,
    nullable: true,
  })
  public upperReserveMargin!: string | null;

  @Column({ name: 'expected_reserve_passes', type: 'boolean', nullable: true })
  public expectedReservePasses!: boolean | null;

  @Column({ name: 'upper_reserve_passes', type: 'boolean', nullable: true })
  public upperReservePasses!: boolean | null;

  @Column({ name: 'capacity_breach_timeline_key', type: 'char', length: 64, nullable: true })
  public capacityBreachTimelineKey!: string | null;

  @Column({ name: 'first_breach_timeline_key', type: 'char', length: 64, nullable: true })
  public firstBreachTimelineKey!: string | null;

  @Column({ name: 'confidence_score', type: 'tinyint', unsigned: true, nullable: true })
  public confidenceScore!: number | null;

  @Column({
    name: 'confidence_level',
    type: 'enum',
    enum: ['HIGH', 'MEDIUM', 'LOW', 'UNAVAILABLE'],
  })
  public confidenceLevel!: 'HIGH' | 'MEDIUM' | 'LOW' | 'UNAVAILABLE';

  @Column({ name: 'confidence_version', type: 'varchar', length: 80 })
  public confidenceVersion!: string;

  @Column({ name: 'factor_breakdown', type: 'json' })
  public factorBreakdown!: Record<string, unknown>;

  @Column({ name: 'confidence_components', type: 'json' })
  public confidenceComponents!: Record<string, number | null>;

  @Column({ name: 'confidence_reasons', type: 'json' })
  public confidenceReasons!: readonly string[];

  @Column({ name: 'reason_codes', type: 'json' })
  public reasonCodes!: readonly string[];

  @Column({ name: 'assumptions', type: 'json' })
  public assumptions!: readonly string[];

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @OneToOne(() => FlightAnalysis, { onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'flight_analysis_id', referencedColumnName: 'id' })
  public flightAnalysis!: FlightAnalysis;
}
