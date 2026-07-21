import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import type {
  SafetyRuleCategory,
  SafetyRuleCondition,
  SafetyRuleEvidenceField,
  SafetyRuleType,
} from '../safety-rule.types';
import { SafetyRuleSet } from './safety-rule-set.entity';

@Entity({ name: 'safety_rules' })
@Index('uq_safety_rules_rule_set_code', ['safetyRuleSetId', 'code'], { unique: true })
@Index('idx_safety_rules_evaluation', ['safetyRuleSetId', 'enabled', 'evaluationOrder'])
export class SafetyRule {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ name: 'safety_rule_set_id', type: 'bigint', unsigned: true })
  public safetyRuleSetId!: string;

  @Column({ type: 'varchar', length: 120 })
  public code!: string;

  @Column({ type: 'enum', enum: ['HARD_BLOCKER', 'NON_BLOCKING', 'DATA_QUALITY', 'SCORE_PENALTY'] })
  public type!: SafetyRuleType;

  @Column({
    type: 'enum',
    enum: ['RESTRICTED_ZONE', 'WEATHER', 'TERRAIN', 'BATTERY', 'DATA_QUALITY', 'SYSTEM'],
  })
  public category!: SafetyRuleCategory;

  @Column({ type: 'enum', enum: ['INFO', 'WARNING', 'CRITICAL'] })
  public severity!: 'INFO' | 'WARNING' | 'CRITICAL';

  @Column({ name: 'is_blocker', type: 'boolean' })
  public isBlocker!: boolean;

  @Column({ name: 'evaluation_order', type: 'int', unsigned: true })
  public evaluationOrder!: number;

  @Column({ type: 'boolean', default: true })
  public enabled!: boolean;

  @Column({ name: 'reason_code', type: 'varchar', length: 120 })
  public reasonCode!: string;

  @Column({ type: 'varchar', length: 300 })
  public message!: string;

  @Column({ type: 'varchar', length: 400 })
  public recommendation!: string;

  @Column({ name: 'condition_config', type: 'json' })
  public conditionConfig!: SafetyRuleCondition;

  @Column({ name: 'evidence_required', type: 'json' })
  public evidenceRequired!: readonly SafetyRuleEvidenceField[];

  @ManyToOne(() => SafetyRuleSet, (ruleSet) => ruleSet.rules, {
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'safety_rule_set_id', referencedColumnName: 'id' })
  public ruleSet!: SafetyRuleSet;
}
