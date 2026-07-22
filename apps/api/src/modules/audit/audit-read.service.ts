import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { SelectQueryBuilder } from 'typeorm';
import { Repository } from 'typeorm';

import { API_ERROR_CODES } from '@api/common/http/api-error-response';
import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';

import type { AuditListQuery } from './audit-read.dto';
import { auditJsonSize, createAuditDiff, redactAuditValue } from './audit-read-safety';
import { AuditLog } from './entities/audit-log.entity';
import { AuditAction, AuditEntityType, AuditResult } from './entities/audit-log.enums';

const moduleEntities: Readonly<Record<NonNullable<AuditListQuery['module']>, AuditEntityType>> = {
  DRONE_MODELS: AuditEntityType.DRONE_MODEL,
  RESTRICTED_ZONES: AuditEntityType.RESTRICTED_ZONE,
  SAFETY_RULES: AuditEntityType.SAFETY_RULE_SET,
  USERS: AuditEntityType.USER,
};

function snapshotSummary(value: unknown) {
  const storedSize = auditJsonSize(value);
  return { isPresent: value !== null, isTruncated: false, originalSize: storedSize, storedSize };
}

@Injectable()
export class AuditReadService {
  public constructor(
    @InjectRepository(AuditLog) private readonly audits: Repository<AuditLog>,
    @Optional() private readonly logger?: StructuredLoggerService,
  ) {}

  public async list(query: AuditListQuery) {
    const builder = this.audits.createQueryBuilder('audit');
    this.applyFilters(builder, query);
    const [rows, total] = await builder
      .orderBy('audit.createdAt', 'DESC')
      .addOrderBy('audit.id', 'DESC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();

    return {
      items: rows.map((row) => ({
        action: row.action,
        actor: {
          id: row.actorUserId,
          identifier: row.actorIdentifier,
          role: row.actorRole,
          status: row.actorStatus,
        },
        changedFields: row.changedFields,
        entityId: row.entityId,
        entityType: row.entityType,
        id: row.id,
        method: row.requestMethod,
        occurredAt: row.createdAt.toISOString(),
        path: row.requestPath,
        requestId: row.requestId,
        result: row.result,
        snapshots: {
          after: snapshotSummary(row.afterSnapshot),
          before: snapshotSummary(row.beforeSnapshot),
        },
      })),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  public async get(id: string) {
    const row = await this.audits.findOne({ where: { id } });
    if (row === null) {
      throw new NotFoundException({
        code: API_ERROR_CODES.AUDIT_LOG_NOT_FOUND,
        message: 'Audit log was not found',
      });
    }

    const redactedPaths = new Set<string>();
    const onRedaction = (path: string) => redactedPaths.add(path);
    const before =
      row.beforeSnapshot === null ? null : redactAuditValue(row.beforeSnapshot, onRedaction);
    const after =
      row.afterSnapshot === null ? null : redactAuditValue(row.afterSnapshot, onRedaction);
    const metadata = row.metadata === null ? null : redactAuditValue(row.metadata, onRedaction);
    if (redactedPaths.size > 0) {
      this.logger?.warn('Redacted unsafe legacy audit fields', {
        auditId: row.id,
        context: AuditReadService.name,
      });
    }

    return {
      action: row.action,
      actor: {
        id: row.actorUserId,
        identifier: row.actorIdentifier,
        role: row.actorRole,
        status: row.actorStatus,
      },
      after,
      before,
      changedFields: row.changedFields,
      createdAt: row.createdAt.toISOString(),
      diff: createAuditDiff(before, after),
      entityId: row.entityId,
      entityType: row.entityType,
      id: row.id,
      metadata,
      metadataVersion: row.metadataVersion,
      method: row.requestMethod,
      occurredAt: row.createdAt.toISOString(),
      parentEntityId: row.parentEntityId,
      parentEntityType: row.parentEntityType,
      path: row.requestPath,
      redaction: { applied: redactedPaths.size > 0, paths: [...redactedPaths].sort() },
      requestId: row.requestId,
      result: row.result,
      snapshots: {
        after: snapshotSummary(row.afterSnapshot),
        before: snapshotSummary(row.beforeSnapshot),
      },
    };
  }

  public options() {
    return {
      actions: Object.values(AuditAction),
      entityTypes: Object.values(AuditEntityType),
      modules: Object.keys(moduleEntities),
      results: Object.values(AuditResult),
    };
  }

  private applyFilters(builder: SelectQueryBuilder<AuditLog>, query: AuditListQuery): void {
    if (query.actorId) builder.andWhere('audit.actorUserId = :actorId', { actorId: query.actorId });
    if (query.actorSearch)
      builder.andWhere('audit.actorIdentifier LIKE :actorSearch', {
        actorSearch: `%${query.actorSearch}%`,
      });
    if (query.action) builder.andWhere('audit.action = :action', { action: query.action });
    if (query.entityType)
      builder.andWhere('audit.entityType = :entityType', { entityType: query.entityType });
    if (query.entityId)
      builder.andWhere('audit.entityId = :entityId', { entityId: query.entityId });
    if (query.module)
      builder.andWhere('audit.entityType = :moduleEntityType', {
        moduleEntityType: moduleEntities[query.module],
      });
    if (query.result) builder.andWhere('audit.result = :result', { result: query.result });
    if (query.requestId)
      builder.andWhere('audit.requestId = :requestId', { requestId: query.requestId });
    if (query.method) builder.andWhere('audit.requestMethod = :method', { method: query.method });
    if (query.path) builder.andWhere('audit.requestPath LIKE :path', { path: `%${query.path}%` });
    if (query.dateFrom)
      builder.andWhere('audit.createdAt >= :dateFrom', { dateFrom: new Date(query.dateFrom) });
    if (query.dateTo)
      builder.andWhere('audit.createdAt <= :dateTo', { dateTo: new Date(query.dateTo) });
    if (query.changedField)
      builder.andWhere('JSON_CONTAINS(audit.changed_fields, :changedField)', {
        changedField: JSON.stringify(query.changedField),
      });
    if (query.search) {
      builder.andWhere(
        '(audit.actorIdentifier LIKE :search OR audit.entityId LIKE :search OR audit.requestId LIKE :search)',
        { search: `%${query.search}%` },
      );
    }
  }
}
