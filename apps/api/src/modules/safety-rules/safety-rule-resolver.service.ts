import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { SafetyRuleSet } from './entities/safety-rule-set.entity';

export class SafetyRuleResolutionError extends Error {
  public constructor(
    public readonly code:
      | 'SAFETY_RULE_SET_NOT_FOUND'
      | 'SAFETY_RULE_NO_APPLICABLE_VERSION'
      | 'SAFETY_RULE_AMBIGUOUS_VERSION',
  ) {
    super(code);
    this.name = 'SafetyRuleResolutionError';
  }
}

@Injectable()
export class SafetyRuleResolver {
  public constructor(private readonly dataSource: DataSource) {}

  public async resolveFor(
    effectiveAt: Date,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<SafetyRuleSet> {
    const candidates = await manager
      .getRepository(SafetyRuleSet)
      .createQueryBuilder('ruleSet')
      .where('ruleSet.status = :status', { status: 'PUBLISHED' })
      .andWhere('ruleSet.effective_from <= :effectiveAt', { effectiveAt })
      .andWhere('(ruleSet.effective_until IS NULL OR ruleSet.effective_until > :effectiveAt)', {
        effectiveAt,
      })
      .orderBy('ruleSet.effective_from', 'DESC')
      .getMany();
    if (candidates.length === 0)
      throw new SafetyRuleResolutionError('SAFETY_RULE_NO_APPLICABLE_VERSION');
    if (candidates.length > 1 && !this.isSupersessionChain(candidates)) {
      throw new SafetyRuleResolutionError('SAFETY_RULE_AMBIGUOUS_VERSION');
    }
    const [ruleSet] = candidates;
    if (ruleSet === undefined)
      throw new SafetyRuleResolutionError('SAFETY_RULE_NO_APPLICABLE_VERSION');
    return ruleSet;
  }

  public async resolveExact(
    id: string,
    version: string,
    configHash: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<SafetyRuleSet> {
    const ruleSet = await manager.getRepository(SafetyRuleSet).findOne({ where: { id } });
    if (
      ruleSet === null ||
      (ruleSet.status !== 'PUBLISHED' && ruleSet.status !== 'ARCHIVED') ||
      ruleSet.version !== version ||
      ruleSet.configHash !== configHash
    ) {
      throw new SafetyRuleResolutionError('SAFETY_RULE_SET_NOT_FOUND');
    }
    return ruleSet;
  }

  private isSupersessionChain(candidates: readonly SafetyRuleSet[]): boolean {
    return candidates.slice(1).every((predecessor, index) => {
      const successor = candidates[index];
      return successor?.supersedesSafetyRuleSetId === predecessor.id;
    });
  }
}
