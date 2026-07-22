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

import type { SafetyRuleStatus } from '../safety-rule.types';
import type { SafetyRulePolicyConfig } from '../safety-rule.types';
import { SafetyRule } from './safety-rule.entity';

@Entity({ name: 'safety_rule_sets' })
@Index('uq_safety_rule_sets_key_version', ['key', 'version'], { unique: true })
@Index('idx_safety_rule_sets_resolution', ['status', 'effectiveFrom', 'effectiveUntil'])
export class SafetyRuleSet {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  public id!: string;

  @Column({ type: 'varchar', length: 80 })
  public key!: string;

  @Column({ type: 'varchar', length: 80 })
  public version!: string;

  @Column({ name: 'display_name', type: 'varchar', length: 160 })
  public displayName!: string;

  @Column({ type: 'text' })
  public description!: string;

  @Column({ type: 'enum', enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'] })
  public status!: SafetyRuleStatus;

  @Column({ name: 'effective_from', type: 'datetime', precision: 3 })
  public effectiveFrom!: Date;

  @Column({ name: 'effective_until', type: 'datetime', precision: 3, nullable: true })
  public effectiveUntil!: Date | null;

  @Column({ name: 'supersedes_safety_rule_set_id', type: 'bigint', unsigned: true, nullable: true })
  public supersedesSafetyRuleSetId!: string | null;

  @Column({ name: 'published_at', type: 'datetime', precision: 3, nullable: true })
  public publishedAt!: Date | null;

  @Column({ name: 'schema_version', type: 'varchar', length: 80 })
  public schemaVersion!: string;

  @Column({ name: 'config_hash', type: 'char', length: 64 })
  public configHash!: string;

  @Column({ name: 'canonical_config', type: 'json' })
  public canonicalConfig!: Record<string, unknown>;

  @Column({ name: 'policy_config', type: 'json' })
  public policyConfig!: SafetyRulePolicyConfig;

  @Column({ name: 'score_formula_version', type: 'varchar', length: 80 })
  public scoreFormulaVersion!: string;

  @Column({ name: 'confidence_policy_version', type: 'varchar', length: 80 })
  public confidencePolicyVersion!: string;

  @Column({ name: 'status_policy_version', type: 'varchar', length: 80 })
  public statusPolicyVersion!: string;

  @Column({ type: 'int', unsigned: true, default: 1 })
  public revision!: number;

  @Column({ type: 'varchar', length: 80 })
  public source!: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  public updatedAt!: Date;

  @Column({ name: 'archived_at', type: 'datetime', precision: 3, nullable: true })
  public archivedAt!: Date | null;

  @OneToMany(() => SafetyRule, (rule) => rule.ruleSet)
  public rules!: SafetyRule[];

  @ManyToOne(() => SafetyRuleSet, { nullable: true, onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'supersedes_safety_rule_set_id', referencedColumnName: 'id' })
  public supersedesSafetyRuleSet!: SafetyRuleSet | null;
}
