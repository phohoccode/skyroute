import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { AnalysisSafetyEvaluation } from './analysis-safety-evaluation.entity';
import { SafetyRule } from './safety-rule.entity';

@Entity({ name: 'analysis_safety_penalties' })
@Index(
  'uq_analysis_safety_penalties_evaluation_key',
  ['analysisSafetyEvaluationId', 'penaltyKey'],
  {
    unique: true,
  },
)
@Index('idx_analysis_safety_penalties_evaluation_order', [
  'analysisSafetyEvaluationId',
  'evaluationOrder',
])
export class AnalysisSafetyPenalty {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true }) public id!: string;
  @Column({ name: 'analysis_safety_evaluation_id', type: 'bigint', unsigned: true })
  public analysisSafetyEvaluationId!: string;
  @Column({ name: 'safety_rule_id', type: 'bigint', unsigned: true }) public safetyRuleId!: string;
  @Column({ name: 'penalty_key', type: 'char', length: 64 }) public penaltyKey!: string;
  @Column({ name: 'rule_code', type: 'varchar', length: 120 }) public ruleCode!: string;
  @Column({ name: 'reason_code', type: 'varchar', length: 120 }) public reasonCode!: string;
  @Column({
    type: 'enum',
    enum: ['RESTRICTED_ZONE', 'WEATHER', 'TERRAIN', 'BATTERY', 'DATA_QUALITY', 'SYSTEM'],
  })
  public category!: string;
  @Column({ name: 'penalty_points', type: 'decimal', precision: 10, scale: 3 })
  public penaltyPoints!: string;
  @Column({ name: 'raw_value', type: 'decimal', precision: 18, scale: 6, nullable: true })
  public rawValue!: string | null;
  @Column({ name: 'threshold_value', type: 'decimal', precision: 18, scale: 6, nullable: true })
  public thresholdValue!: string | null;
  @Column({ name: 'source_references', type: 'json' }) public sourceReferences!: readonly string[];
  @Column({ name: 'finding_references', type: 'json' })
  public findingReferences!: readonly string[];
  @Column({ name: 'location_metadata', type: 'json', nullable: true })
  public locationMetadata!: Record<string, unknown> | null;
  @Column({ name: 'context_metadata', type: 'json' }) public contextMetadata!: Record<
    string,
    unknown
  >;
  @Column({ name: 'evaluation_order', type: 'int', unsigned: true })
  public evaluationOrder!: number;
  @Column({ name: 'score_formula_version', type: 'varchar', length: 80 })
  public scoreFormulaVersion!: string;
  @Column({ name: 'rule_set_version', type: 'varchar', length: 80 }) public ruleSetVersion!: string;
  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 }) public createdAt!: Date;
  @ManyToOne(() => AnalysisSafetyEvaluation, (evaluation) => evaluation.penalties, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'analysis_safety_evaluation_id', referencedColumnName: 'id' })
  public evaluation!: AnalysisSafetyEvaluation;
  @ManyToOne(() => SafetyRule, { onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'safety_rule_id', referencedColumnName: 'id' })
  public rule!: SafetyRule;
}
