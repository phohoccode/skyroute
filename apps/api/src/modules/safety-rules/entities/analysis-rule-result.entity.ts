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

@Entity({ name: 'analysis_rule_results' })
@Index('uq_analysis_rule_results_evaluation_key', ['analysisSafetyEvaluationId', 'resultKey'], {
  unique: true,
})
export class AnalysisRuleResult {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true }) public id!: string;
  @Column({ name: 'analysis_safety_evaluation_id', type: 'bigint', unsigned: true })
  public analysisSafetyEvaluationId!: string;
  @Column({ name: 'safety_rule_id', type: 'bigint', unsigned: true }) public safetyRuleId!: string;
  @Column({ name: 'rule_code', type: 'varchar', length: 120 }) public ruleCode!: string;
  @Column({ name: 'result_key', type: 'char', length: 64 }) public resultKey!: string;
  @Column({ type: 'boolean' }) public matched!: boolean;
  @Column({ type: 'boolean' }) public blocker!: boolean;
  @Column({ name: 'reason_code', type: 'varchar', length: 120, nullable: true })
  public reasonCode!: string | null;
  @Column({ name: 'normalized_finding_ref', type: 'char', length: 64, nullable: true })
  public normalizedFindingRef!: string | null;
  @Column({ name: 'source_references', type: 'json' }) public sourceReferences!: readonly string[];
  @Column({ name: 'location_metadata', type: 'json', nullable: true })
  public locationMetadata!: Record<string, unknown> | null;
  @Column({ name: 'evaluation_metadata', type: 'json' }) public evaluationMetadata!: Record<
    string,
    unknown
  >;
  @CreateDateColumn({ name: 'evaluated_at', type: 'datetime', precision: 3 })
  public evaluatedAt!: Date;
  @ManyToOne(() => AnalysisSafetyEvaluation, (evaluation) => evaluation.results, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'analysis_safety_evaluation_id', referencedColumnName: 'id' })
  public evaluation!: AnalysisSafetyEvaluation;
  @ManyToOne(() => SafetyRule, { onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'safety_rule_id', referencedColumnName: 'id' })
  public rule!: SafetyRule;
}
