import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';

import { AnalysisRuleResult } from './analysis-rule-result.entity';
import { AnalysisSafetyPenalty } from './analysis-safety-penalty.entity';
import { SafetyRuleSet } from './safety-rule-set.entity';

@Entity({ name: 'analysis_safety_evaluations' })
@Index('uq_analysis_safety_evaluations_analysis', ['flightAnalysisId'], { unique: true })
export class AnalysisSafetyEvaluation {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;
  @Column({ name: 'flight_analysis_id', type: 'bigint', unsigned: true })
  public flightAnalysisId!: string;
  @Column({ name: 'safety_rule_set_id', type: 'bigint', unsigned: true })
  public safetyRuleSetId!: string;
  @Column({ name: 'rule_set_version', type: 'varchar', length: 80 }) public ruleSetVersion!: string;
  @Column({ name: 'rule_set_hash', type: 'char', length: 64 }) public ruleSetHash!: string;
  @Column({ type: 'enum', enum: ['HARD_RULES_COMPLETED', 'COMPLETED', 'FAILED'] })
  public status!: 'HARD_RULES_COMPLETED' | 'COMPLETED' | 'FAILED';
  @Column({ name: 'has_blockers', type: 'boolean', default: false }) public hasBlockers!: boolean;
  @Column({ name: 'blocker_count', type: 'int', unsigned: true, default: 0 })
  public blockerCount!: number;
  @Column({ name: 'matched_rule_count', type: 'int', unsigned: true, default: 0 })
  public matchedRuleCount!: number;
  @Column({ name: 'unresolved_count', type: 'int', unsigned: true, default: 0 })
  public unresolvedCount!: number;
  @Column({ name: 'provider_coverage', type: 'json' }) public providerCoverage!: Record<
    string,
    string
  >;
  @Column({ name: 'engine_version', type: 'varchar', length: 80 }) public engineVersion!: string;
  @Column({ name: 'failure_code', type: 'varchar', length: 100, nullable: true })
  public failureCode!: string | null;
  @Column({ name: 'safety_score', type: 'tinyint', unsigned: true, nullable: true })
  public safetyScore!: number | null;
  @Column({ name: 'base_score', type: 'tinyint', unsigned: true, nullable: true })
  public baseScore!: number | null;
  @Column({ name: 'total_penalty', type: 'decimal', precision: 10, scale: 3, nullable: true })
  public totalPenalty!: string | null;
  @Column({ name: 'score_formula_version', type: 'varchar', length: 80, nullable: true })
  public scoreFormulaVersion!: string | null;
  @Column({ name: 'score_config_version', type: 'varchar', length: 80, nullable: true })
  public scoreConfigVersion!: string | null;
  @Column({ name: 'score_config_hash', type: 'char', length: 64, nullable: true })
  public scoreConfigHash!: string | null;
  @Column({ name: 'score_breakdown', type: 'json', nullable: true })
  public scoreBreakdown!: Record<string, unknown> | null;
  @Column({ name: 'confidence_score', type: 'tinyint', unsigned: true, nullable: true })
  public confidenceScore!: number | null;
  @Column({
    name: 'confidence_level',
    type: 'enum',
    enum: ['HIGH', 'MEDIUM', 'LOW', 'UNAVAILABLE'],
    nullable: true,
  })
  public confidenceLevel!: 'HIGH' | 'MEDIUM' | 'LOW' | 'UNAVAILABLE' | null;
  @Column({ name: 'confidence_version', type: 'varchar', length: 80, nullable: true })
  public confidenceVersion!: string | null;
  @Column({ name: 'confidence_reasons', type: 'json', nullable: true })
  public confidenceReasons!: readonly string[] | null;
  @Column({ name: 'confidence_components', type: 'json', nullable: true })
  public confidenceComponents!: Record<string, number | null> | null;
  @Column({
    name: 'safety_status',
    type: 'enum',
    enum: ['BLOCKED', 'WARNING', 'READY_CANDIDATE'],
    nullable: true,
  })
  public safetyStatus!: 'BLOCKED' | 'WARNING' | 'READY_CANDIDATE' | null;
  @Column({ name: 'status_policy_version', type: 'varchar', length: 80, nullable: true })
  public statusPolicyVersion!: string | null;
  @Column({ name: 'status_reasons', type: 'json', nullable: true })
  public statusReasons!: readonly string[] | null;
  @Column({ name: 'scoring_calculated_at', type: 'datetime', precision: 3, nullable: true })
  public scoringCalculatedAt!: Date | null;
  @Column({ name: 'status_resolved_at', type: 'datetime', precision: 3, nullable: true })
  public statusResolvedAt!: Date | null;
  @CreateDateColumn({ name: 'evaluated_at', type: 'datetime', precision: 3 })
  public evaluatedAt!: Date;
  @ManyToOne(() => FlightAnalysis, { onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'flight_analysis_id', referencedColumnName: 'id' })
  public flightAnalysis!: FlightAnalysis;
  @ManyToOne(() => SafetyRuleSet, { onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'safety_rule_set_id', referencedColumnName: 'id' })
  public ruleSet!: SafetyRuleSet;
  @OneToMany(() => AnalysisRuleResult, (result) => result.evaluation)
  public results!: AnalysisRuleResult[];
  @OneToMany(() => AnalysisSafetyPenalty, (penalty) => penalty.evaluation)
  public penalties!: AnalysisSafetyPenalty[];
}
