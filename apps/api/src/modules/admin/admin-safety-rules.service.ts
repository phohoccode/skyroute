import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, type EntityManager, QueryFailedError } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { API_ERROR_CODES } from '@api/common/http/api-error-response';
import { AuditLogService } from '@api/modules/audit/audit-log.service';
import { AuditAction, AuditEntityType } from '@api/modules/audit/entities/audit-log.enums';
import { SafetyRule } from '@api/modules/safety-rules/entities/safety-rule.entity';
import { SafetyRuleSet } from '@api/modules/safety-rules/entities/safety-rule-set.entity';
import {
  SafetyRuleDraftValidator,
  type SafetyRuleValidationResult,
} from '@api/modules/safety-rules/safety-rule-draft-validator.service';
import {
  SAFETY_RULE_SET_KEY_MVP,
  type SafetyRuleCanonicalConfig,
  type SafetyRuleDraftDefinition,
} from '@api/modules/safety-rules/safety-rule.types';

import type {
  CreateSafetyRuleVersionDto,
  ListSafetyRulesQuery,
  PreviewSafetyRuleDraftDto,
  SafetyRuleActionDto,
  SafetyRuleDraftDto,
  UpdateSafetyRuleDraftDto,
} from './admin-safety-rules.dto';

type RuleSetDetail = ReturnType<typeof toDetail>;

function draftDefinition(
  input: SafetyRuleDraftDto | UpdateSafetyRuleDraftDto | PreviewSafetyRuleDraftDto,
  version = 'version' in input ? input.version : '',
): SafetyRuleDraftDefinition {
  return {
    confidencePolicyVersion: input.confidencePolicyVersion,
    description: input.description,
    displayName: input.displayName,
    effectiveFrom: input.effectiveFrom,
    effectiveUntil: input.effectiveUntil,
    policyConfig: input.policyConfig,
    rules: input.rules as SafetyRuleDraftDefinition['rules'],
    schemaVersion: input.schemaVersion,
    scoreFormulaVersion: input.scoreFormulaVersion,
    statusPolicyVersion: input.statusPolicyVersion,
    version,
  };
}

function apiError(
  status: 'badRequest' | 'conflict' | 'notFound',
  code: keyof typeof API_ERROR_CODES,
  message: string,
) {
  const body = { code: API_ERROR_CODES[code], message };
  if (status === 'conflict') return new ConflictException(body);
  if (status === 'notFound') return new NotFoundException(body);
  return new BadRequestException(body);
}

function iso(value: Date | null): string | null {
  return value?.toISOString() ?? null;
}

function orderedRules(ruleSet: SafetyRuleSet): readonly SafetyRule[] {
  return [...(ruleSet.rules ?? [])].toSorted((left, right) => {
    const order = left.evaluationOrder - right.evaluationOrder;
    return order === 0 ? left.code.localeCompare(right.code) : order;
  });
}

function toDraftDefinition(ruleSet: SafetyRuleSet): SafetyRuleDraftDefinition {
  return {
    confidencePolicyVersion: ruleSet.confidencePolicyVersion,
    description: ruleSet.description,
    displayName: ruleSet.displayName,
    effectiveFrom: ruleSet.effectiveFrom.toISOString(),
    effectiveUntil: iso(ruleSet.effectiveUntil),
    policyConfig: ruleSet.policyConfig,
    rules: orderedRules(ruleSet).map((rule) => ({
      category: rule.category,
      code: rule.code,
      condition: rule.conditionConfig,
      enabled: rule.enabled,
      evaluationOrder: rule.evaluationOrder,
      evidenceRequired: rule.evidenceRequired,
      isBlocker: rule.isBlocker,
      message: rule.message,
      reasonCode: rule.reasonCode,
      recommendation: rule.recommendation,
      severity: rule.severity,
      type: rule.type,
    })),
    schemaVersion: ruleSet.schemaVersion,
    scoreFormulaVersion: ruleSet.scoreFormulaVersion,
    statusPolicyVersion: ruleSet.statusPolicyVersion,
    version: ruleSet.version,
  };
}

function toCanonical(ruleSet: SafetyRuleSet): SafetyRuleCanonicalConfig {
  return {
    ...toDraftDefinition(ruleSet),
    key: ruleSet.key,
    source: ruleSet.source,
    supersedesVersion: ruleSet.supersedesSafetyRuleSet?.version ?? null,
  };
}

function counts(ruleSet: SafetyRuleSet) {
  const rules = orderedRules(ruleSet);
  return {
    blockerCount: rules.filter((rule) => rule.enabled && rule.isBlocker).length,
    enabledCount: rules.filter((rule) => rule.enabled).length,
    penaltyCount: rules.filter((rule) => rule.enabled && rule.type === 'SCORE_PENALTY').length,
    ruleCount: rules.length,
  };
}

function toDetail(ruleSet: SafetyRuleSet, includeRules = true) {
  return {
    archivedAt: iso(ruleSet.archivedAt),
    canonicalHash: ruleSet.configHash,
    confidencePolicyVersion: ruleSet.confidencePolicyVersion,
    counts: counts(ruleSet),
    createdAt: ruleSet.createdAt.toISOString(),
    description: ruleSet.description,
    displayName: ruleSet.displayName,
    effectiveFrom: ruleSet.effectiveFrom.toISOString(),
    effectiveUntil: iso(ruleSet.effectiveUntil),
    id: ruleSet.id,
    key: ruleSet.key,
    policyConfig: ruleSet.policyConfig,
    publishedAt: iso(ruleSet.publishedAt),
    revision: ruleSet.revision,
    ...(includeRules ? { rules: toDraftDefinition(ruleSet).rules } : {}),
    schemaVersion: ruleSet.schemaVersion,
    scoreFormulaVersion: ruleSet.scoreFormulaVersion,
    source: ruleSet.source,
    sourceRuleSetId: ruleSet.supersedesSafetyRuleSetId,
    sourceVersion: ruleSet.supersedesSafetyRuleSet?.version ?? null,
    status: ruleSet.status,
    statusPolicyVersion: ruleSet.statusPolicyVersion,
    updatedAt: ruleSet.updatedAt.toISOString(),
    version: ruleSet.version,
  };
}

function auditSnapshot(detail: RuleSetDetail): Record<string, unknown> {
  return {
    id: detail.id,
    key: detail.key,
    version: detail.version,
    status: detail.status,
    effectiveFrom: detail.effectiveFrom,
    effectiveUntil: detail.effectiveUntil,
    schemaVersion: detail.schemaVersion,
    scoreFormulaVersion: detail.scoreFormulaVersion,
    confidencePolicyVersion: detail.confidencePolicyVersion,
    statusPolicyVersion: detail.statusPolicyVersion,
    canonicalHash: detail.canonicalHash,
    sourceVersion: detail.sourceVersion,
    counts: detail.counts,
    ruleCodes: detail.rules?.map((rule) => ({
      code: rule.code,
      enabled: rule.enabled,
      evaluationOrder: rule.evaluationOrder,
      type: rule.type,
    })),
    revision: detail.revision,
  };
}

function validationFailure(validation: SafetyRuleValidationResult): BadRequestException {
  return new BadRequestException({
    code: API_ERROR_CODES.SAFETY_RULE_VALIDATION_FAILED,
    fieldErrors: validation.errors.map(({ code, path }) => ({ code, path })),
    message: 'Safety rule validation failed.',
  });
}

@Injectable()
export class AdminSafetyRulesService {
  public constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditLogService,
    private readonly validator: SafetyRuleDraftValidator,
  ) {}

  public async list(query: ListSafetyRulesQuery) {
    const builder = this.dataSource
      .getRepository(SafetyRuleSet)
      .createQueryBuilder('ruleSet')
      .leftJoinAndSelect('ruleSet.rules', 'rules')
      .leftJoinAndSelect('ruleSet.supersedesSafetyRuleSet', 'supersedes');
    if (query.search)
      builder.andWhere('(ruleSet.version LIKE :search OR ruleSet.displayName LIKE :search)', {
        search: `%${query.search}%`,
      });
    if (query.status) builder.andWhere('ruleSet.status = :status', { status: query.status });
    if (query.version)
      builder.andWhere('ruleSet.version LIKE :version', { version: `%${query.version}%` });
    if (query.effectiveAt) {
      builder
        .andWhere('ruleSet.effective_from <= :effectiveAt', {
          effectiveAt: new Date(query.effectiveAt),
        })
        .andWhere('(ruleSet.effective_until IS NULL OR :effectiveAt < ruleSet.effective_until)', {
          effectiveAt: new Date(query.effectiveAt),
        });
    }
    if (query.sort === 'effective') builder.orderBy('ruleSet.effectiveFrom', 'DESC');
    else if (query.sort === 'version') builder.orderBy('ruleSet.version', 'DESC');
    else builder.orderBy('ruleSet.updatedAt', 'DESC');
    builder
      .addOrderBy('ruleSet.id', 'DESC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize);
    const [items, total] = await builder.getManyAndCount();
    return {
      items: items.map((item) => toDetail(item, false)),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  public async get(id: string): Promise<RuleSetDetail> {
    return toDetail(await this.find(this.dataSource.manager, id));
  }

  public async create(principal: AuthenticatedPrincipal, input: SafetyRuleDraftDto) {
    const definition = draftDefinition(input);
    const validation = this.validator.validate(definition, {
      key: SAFETY_RULE_SET_KEY_MVP,
      source: 'ADMIN',
      supersedesVersion: null,
    });
    if (!validation.valid || validation.normalized === null || validation.canonicalHash === null)
      throw validationFailure(validation);
    try {
      return await this.audit.executeRequiredWithAudit(principal, async (manager) => {
        const ruleSet = await this.insertDraft(manager, validation.normalized!, null);
        const result = toDetail(ruleSet);
        return {
          result,
          audit: {
            action: AuditAction.SAFETY_RULE_DRAFT_CREATED,
            entityId: ruleSet.id,
            entityType: AuditEntityType.SAFETY_RULE_SET,
            before: {},
            after: auditSnapshot(result),
            changedFields: ['created'],
          },
        };
      });
    } catch (error) {
      this.rethrowDuplicate(error);
    }
  }

  public async update(
    principal: AuthenticatedPrincipal,
    id: string,
    input: UpdateSafetyRuleDraftDto,
  ) {
    return this.audit.executeRequiredWithAudit(principal, async (manager) => {
      const current = await this.lock(manager, id);
      this.requireDraft(current);
      this.requireRevision(current, input.expectedRevision);
      const definition = draftDefinition(input, current.version);
      const validation = this.validator.validate(definition, {
        key: current.key,
        source: current.source,
        supersedesVersion: current.supersedesSafetyRuleSet?.version ?? null,
      });
      if (!validation.valid || validation.normalized === null || validation.canonicalHash === null)
        throw validationFailure(validation);
      const before = toDetail(current);
      await this.replaceDraft(manager, current, validation.normalized, validation.canonicalHash);
      const result = toDetail(await this.find(manager, id));
      return {
        result,
        audit: {
          action: AuditAction.SAFETY_RULE_DRAFT_UPDATED,
          entityId: id,
          entityType: AuditEntityType.SAFETY_RULE_SET,
          before: auditSnapshot(before),
          after: auditSnapshot(result),
          changedFields: ['canonicalHash', 'effectiveWindow', 'policyConfig', 'rules'],
        },
      };
    });
  }

  public async preview(id: string, input: PreviewSafetyRuleDraftDto) {
    const current = await this.find(this.dataSource.manager, id);
    this.requireDraft(current);
    this.requireRevision(current, input.expectedRevision);
    const validation = this.validator.validate(draftDefinition(input), {
      key: current.key,
      source: current.source,
      supersedesVersion: current.supersedesSafetyRuleSet?.version ?? null,
    });
    const base =
      current.supersedesSafetyRuleSetId === null
        ? null
        : await this.find(this.dataSource.manager, current.supersedesSafetyRuleSetId);
    return {
      baseVersion: base?.version ?? null,
      diff:
        validation.normalized === null
          ? { addedRules: [], changedRules: [], items: [], removedRules: [] }
          : this.validator.diff(base === null ? null : toCanonical(base), validation.normalized),
      previewHash: validation.canonicalHash,
      validation,
    };
  }

  public async publish(principal: AuthenticatedPrincipal, id: string, input: SafetyRuleActionDto) {
    return this.audit.executeRequiredWithAudit(principal, async (manager) => {
      const current = await this.lock(manager, id);
      this.requireDraft(current);
      this.requireRevision(current, input.expectedRevision);
      const validation = this.validator.validate(toDraftDefinition(current), {
        key: current.key,
        source: current.source,
        supersedesVersion: current.supersedesSafetyRuleSet?.version ?? null,
      });
      if (!validation.publishable || validation.canonicalHash === null)
        throw validationFailure(validation);
      if (
        input.expectedCanonicalHash === undefined ||
        input.expectedCanonicalHash !== validation.canonicalHash ||
        current.configHash !== validation.canonicalHash
      ) {
        throw apiError(
          'conflict',
          'SAFETY_RULE_PREVIEW_STALE',
          'The draft changed after preview. Preview it again before publishing.',
        );
      }
      await this.assertPublishWindow(manager, current);
      const before = toDetail(current);
      current.status = 'PUBLISHED';
      current.publishedAt = new Date();
      current.archivedAt = null;
      current.revision += 1;
      await manager.getRepository(SafetyRuleSet).save(current);
      const result = toDetail(await this.find(manager, id));
      return {
        result,
        audit: {
          action: AuditAction.SAFETY_RULE_PUBLISHED,
          entityId: id,
          entityType: AuditEntityType.SAFETY_RULE_SET,
          before: auditSnapshot(before),
          after: auditSnapshot(result),
          changedFields: ['publishedAt', 'status'],
        },
      };
    });
  }

  public async archive(principal: AuthenticatedPrincipal, id: string, input: SafetyRuleActionDto) {
    return this.audit.executeRequiredWithAudit(principal, async (manager) => {
      const current = await this.lock(manager, id);
      this.requireRevision(current, input.expectedRevision);
      if (current.status === 'ARCHIVED')
        throw apiError(
          'conflict',
          'SAFETY_RULE_STATUS_TRANSITION_INVALID',
          'Safety rule set is already archived.',
        );
      const before = toDetail(current);
      current.status = 'ARCHIVED';
      current.archivedAt = new Date();
      current.revision += 1;
      await manager.getRepository(SafetyRuleSet).save(current);
      const result = toDetail(await this.find(manager, id));
      return {
        result,
        audit: {
          action: AuditAction.SAFETY_RULE_ARCHIVED,
          entityId: id,
          entityType: AuditEntityType.SAFETY_RULE_SET,
          before: auditSnapshot(before),
          after: auditSnapshot(result),
          changedFields: ['archivedAt', 'status'],
        },
      };
    });
  }

  public async createVersion(
    principal: AuthenticatedPrincipal,
    id: string,
    input: CreateSafetyRuleVersionDto,
  ) {
    try {
      return await this.audit.executeRequiredWithAudit(principal, async (manager) => {
        const current = await this.lock(manager, id);
        this.requireRevision(current, input.expectedRevision);
        if (current.status === 'DRAFT')
          throw apiError(
            'conflict',
            'SAFETY_RULE_STATUS_TRANSITION_INVALID',
            'Create a version from a published or archived rule set.',
          );
        const definition: SafetyRuleDraftDefinition = {
          ...toDraftDefinition(current),
          version: input.version,
        };
        const validation = this.validator.validate(definition, {
          key: current.key,
          source: 'ADMIN',
          supersedesVersion: current.version,
        });
        if (!validation.valid || validation.normalized === null)
          throw validationFailure(validation);
        const ruleSet = await this.insertDraft(manager, validation.normalized, current.id);
        const result = toDetail(ruleSet);
        return {
          result,
          audit: {
            action: AuditAction.SAFETY_RULE_VERSION_CREATED,
            entityId: ruleSet.id,
            entityType: AuditEntityType.SAFETY_RULE_SET,
            before: auditSnapshot(toDetail(current)),
            after: auditSnapshot(result),
            changedFields: ['created', 'sourceVersion', 'version'],
          },
        };
      });
    } catch (error) {
      this.rethrowDuplicate(error);
    }
  }

  private async find(manager: EntityManager, id: string): Promise<SafetyRuleSet> {
    const value = await manager.getRepository(SafetyRuleSet).findOne({
      relations: { rules: true, supersedesSafetyRuleSet: true },
      where: { id },
    });
    if (value === null)
      throw apiError('notFound', 'SAFETY_RULE_SET_NOT_FOUND', 'Safety rule set was not found.');
    return value;
  }

  private async lock(manager: EntityManager, id: string): Promise<SafetyRuleSet> {
    const value = await manager
      .getRepository(SafetyRuleSet)
      .createQueryBuilder('ruleSet')
      .leftJoinAndSelect('ruleSet.rules', 'rules')
      .leftJoinAndSelect('ruleSet.supersedesSafetyRuleSet', 'supersedes')
      .where('ruleSet.id = :id', { id })
      .setLock('pessimistic_write')
      .getOne();
    if (value === null)
      throw apiError('notFound', 'SAFETY_RULE_SET_NOT_FOUND', 'Safety rule set was not found.');
    return value;
  }

  private requireDraft(ruleSet: SafetyRuleSet): void {
    if (ruleSet.status === 'PUBLISHED')
      throw apiError(
        'conflict',
        'SAFETY_RULE_PUBLISHED_IMMUTABLE',
        'Published safety rule sets are immutable. Create a new version.',
      );
    if (ruleSet.status !== 'DRAFT')
      throw apiError('conflict', 'SAFETY_RULE_DRAFT_REQUIRED', 'Only drafts can be edited.');
  }

  private requireRevision(ruleSet: SafetyRuleSet, expected: number): void {
    if (ruleSet.revision !== expected)
      throw apiError(
        'conflict',
        'SAFETY_RULE_VERSION_CONFLICT',
        'Safety rule set changed since it was loaded.',
      );
  }

  private async insertDraft(
    manager: EntityManager,
    config: SafetyRuleCanonicalConfig,
    parentId: string | null,
  ): Promise<SafetyRuleSet> {
    const repository = manager.getRepository(SafetyRuleSet);
    const ruleSet = await repository.save(
      repository.create({
        archivedAt: null,
        canonicalConfig: config,
        confidencePolicyVersion: config.confidencePolicyVersion,
        configHash: this.validator.validate(config, {
          key: config.key,
          source: config.source,
          supersedesVersion: config.supersedesVersion,
        }).canonicalHash!,
        description: config.description,
        displayName: config.displayName,
        effectiveFrom: new Date(config.effectiveFrom),
        effectiveUntil: config.effectiveUntil === null ? null : new Date(config.effectiveUntil),
        key: config.key,
        policyConfig: config.policyConfig,
        publishedAt: null,
        revision: 1,
        schemaVersion: config.schemaVersion,
        scoreFormulaVersion: config.scoreFormulaVersion,
        source: config.source,
        status: 'DRAFT',
        statusPolicyVersion: config.statusPolicyVersion,
        supersedesSafetyRuleSetId: parentId,
        version: config.version,
      }),
    );
    await this.insertRules(manager, ruleSet.id, config.rules);
    return this.find(manager, ruleSet.id);
  }

  private async replaceDraft(
    manager: EntityManager,
    current: SafetyRuleSet,
    config: SafetyRuleCanonicalConfig,
    hash: string,
  ): Promise<void> {
    await manager.getRepository(SafetyRule).delete({ safetyRuleSetId: current.id });
    current.canonicalConfig = config;
    current.confidencePolicyVersion = config.confidencePolicyVersion;
    current.configHash = hash;
    current.description = config.description;
    current.displayName = config.displayName;
    current.effectiveFrom = new Date(config.effectiveFrom);
    current.effectiveUntil =
      config.effectiveUntil === null ? null : new Date(config.effectiveUntil);
    current.policyConfig = config.policyConfig;
    current.revision += 1;
    current.schemaVersion = config.schemaVersion;
    current.scoreFormulaVersion = config.scoreFormulaVersion;
    current.statusPolicyVersion = config.statusPolicyVersion;
    await manager.getRepository(SafetyRuleSet).save(current);
    await this.insertRules(manager, current.id, config.rules);
  }

  private async insertRules(
    manager: EntityManager,
    ruleSetId: string,
    rules: SafetyRuleCanonicalConfig['rules'],
  ): Promise<void> {
    const repository = manager.getRepository(SafetyRule);
    await repository.save(
      rules.map((rule) =>
        repository.create({
          category: rule.category,
          code: rule.code,
          conditionConfig: rule.condition,
          enabled: rule.enabled,
          evaluationOrder: rule.evaluationOrder,
          evidenceRequired: rule.evidenceRequired,
          isBlocker: rule.isBlocker,
          message: rule.message,
          reasonCode: rule.reasonCode,
          recommendation: rule.recommendation,
          safetyRuleSetId: ruleSetId,
          severity: rule.severity,
          type: rule.type,
        }),
      ),
    );
  }

  private async assertPublishWindow(manager: EntityManager, current: SafetyRuleSet): Promise<void> {
    const overlaps = await manager
      .getRepository(SafetyRuleSet)
      .createQueryBuilder('ruleSet')
      .where('ruleSet.key = :key', { key: current.key })
      .andWhere('ruleSet.status = :status', { status: 'PUBLISHED' })
      .andWhere('ruleSet.id <> :id', { id: current.id })
      .andWhere('(ruleSet.effective_until IS NULL OR ruleSet.effective_until > :from)', {
        from: current.effectiveFrom,
      })
      .andWhere('(:until IS NULL OR ruleSet.effective_from < :until)', {
        until: current.effectiveUntil,
      })
      .orderBy('ruleSet.effectiveFrom', 'DESC')
      .addOrderBy('ruleSet.id', 'DESC')
      .getMany();
    const latest = overlaps[0];
    if (
      latest !== undefined &&
      (current.supersedesSafetyRuleSetId !== latest.id ||
        current.effectiveFrom <= latest.effectiveFrom)
    ) {
      throw apiError(
        'conflict',
        'SAFETY_RULE_EFFECTIVE_WINDOW_CONFLICT',
        'Published effective windows must form one deterministic supersession chain.',
      );
    }
  }

  private rethrowDuplicate(error: unknown): never {
    const driverError: unknown = error instanceof QueryFailedError ? error.driverError : null;
    const driverCode: unknown =
      typeof driverError === 'object' && driverError !== null
        ? Reflect.get(driverError, 'code')
        : null;
    if (error instanceof QueryFailedError && driverCode === 'ER_DUP_ENTRY') {
      throw apiError(
        'conflict',
        'SAFETY_RULE_VERSION_ALREADY_EXISTS',
        'That safety rule version already exists.',
      );
    }
    throw error;
  }
}
