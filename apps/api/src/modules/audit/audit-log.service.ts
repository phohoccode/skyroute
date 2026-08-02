import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { CorrelationContextService } from '@api/common/context/correlation-context.service';
import { API_ERROR_CODES } from '@api/common/http/api-error-response';
import { User } from '@api/modules/users/entities/user.entity';
import { UserRole } from '@api/modules/users/entities/user.enums';

import { getAuditActionDefinition } from './audit-action.catalog';
import { AdminAuditWriteFailedException } from './audit.exceptions';
import {
  AuditSnapshotInvalidError,
  AuditSnapshotTooLargeError,
  createAuditSnapshot,
} from './audit-snapshot.factory';
import { AuditLog } from './entities/audit-log.entity';
import { AuditAction, AuditEntityType, AuditResult } from './entities/audit-log.enums';

export type AuditRecordInput = Readonly<{
  action: AuditAction;
  entityId: string;
  entityType: AuditEntityType;
  after: Readonly<Record<string, unknown>>;
  before: Readonly<Record<string, unknown>>;
  changedFields: readonly string[];
  metadata?: Readonly<Record<string, unknown>>;
  parent?: Readonly<{ entityId: string; entityType: AuditEntityType }>;
}>;

@Injectable()
export class AuditLogService {
  public constructor(
    private readonly dataSource: DataSource,
    private readonly correlationContext: CorrelationContextService,
  ) {}

  public async recordSuccess(
    manager: EntityManager,
    principal: AuthenticatedPrincipal,
    input: AuditRecordInput,
  ): Promise<void> {
    const records = await this.createAuditRecords(manager, principal, [input]);
    const record = records[0];
    if (record === undefined) throw new AdminAuditWriteFailedException();

    try {
      await manager.getRepository(AuditLog).insert(record);
    } catch (error) {
      if (error instanceof AdminAuditWriteFailedException) throw error;
      throw new AdminAuditWriteFailedException();
    }
  }

  public async executeRequired<T>(
    principal: AuthenticatedPrincipal,
    input: AuditRecordInput,
    mutation: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    if (principal.role !== UserRole.ADMIN) {
      throw new AdminAuditWriteFailedException(API_ERROR_CODES.ADMIN_AUDIT_REQUIRED);
    }
    return this.dataSource.transaction(async (manager) => {
      const result = await mutation(manager);
      await this.recordSuccess(manager, principal, input);
      return result;
    });
  }

  public async executeRequiredWithAudit<T>(
    principal: AuthenticatedPrincipal,
    mutation: (manager: EntityManager) => Promise<Readonly<{ audit: AuditRecordInput; result: T }>>,
  ): Promise<T> {
    if (principal.role !== UserRole.ADMIN) {
      throw new AdminAuditWriteFailedException(API_ERROR_CODES.ADMIN_AUDIT_REQUIRED);
    }
    return this.dataSource.transaction(async (manager) => {
      const outcome = await mutation(manager);
      await this.recordSuccess(manager, principal, outcome.audit);
      return outcome.result;
    });
  }

  public async executeRequiredWithAudits<T>(
    principal: AuthenticatedPrincipal,
    mutation: (
      manager: EntityManager,
    ) => Promise<Readonly<{ audits: readonly AuditRecordInput[]; result: T }>>,
  ): Promise<T> {
    if (principal.role !== UserRole.ADMIN) {
      throw new AdminAuditWriteFailedException(API_ERROR_CODES.ADMIN_AUDIT_REQUIRED);
    }
    return this.dataSource.transaction(async (manager) => {
      const outcome = await mutation(manager);
      if (outcome.audits.length === 0) {
        throw new AdminAuditWriteFailedException(API_ERROR_CODES.ADMIN_AUDIT_REQUIRED);
      }
      const records = await this.createAuditRecords(manager, principal, outcome.audits);
      try {
        await manager.getRepository(AuditLog).insert(records);
      } catch (error) {
        if (error instanceof AdminAuditWriteFailedException) throw error;
        throw new AdminAuditWriteFailedException();
      }
      return outcome.result;
    });
  }

  private async createAuditRecords(
    manager: EntityManager,
    principal: AuthenticatedPrincipal,
    inputs: readonly AuditRecordInput[],
  ) {
    const snapshots = inputs.map((input) => {
      const definition = getAuditActionDefinition(input.action);
      if (definition.entityType !== input.entityType || !definition.requiresSnapshots) {
        throw new AdminAuditWriteFailedException(API_ERROR_CODES.ADMIN_AUDIT_REQUIRED);
      }
      try {
        return {
          input,
          beforeSnapshot: createAuditSnapshot(input.before),
          afterSnapshot: createAuditSnapshot(input.after),
          metadata: input.metadata === undefined ? null : createAuditSnapshot(input.metadata),
        };
      } catch (error) {
        if (error instanceof AuditSnapshotTooLargeError) {
          throw new AdminAuditWriteFailedException(API_ERROR_CODES.ADMIN_AUDIT_SNAPSHOT_TOO_LARGE);
        }
        if (error instanceof AuditSnapshotInvalidError) {
          throw new AdminAuditWriteFailedException(API_ERROR_CODES.ADMIN_AUDIT_SNAPSHOT_INVALID);
        }
        throw error;
      }
    });
    const actor = await manager.getRepository(User).findOne({
      where: { id: principal.userId },
      select: { id: true, email: true, role: true, status: true },
    });
    if (actor === null || actor.role !== principal.role) {
      throw new AdminAuditWriteFailedException();
    }
    const request = this.correlationContext.getRequestDetails();
    const requestId = this.correlationContext.getCorrelationId() ?? null;
    return snapshots.map(({ afterSnapshot, beforeSnapshot, input, metadata }) => ({
      actorUserId: actor.id,
      actorRole: actor.role,
      actorStatus: actor.status,
      actorIdentifier: actor.email,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      parentEntityType: input.parent?.entityType ?? null,
      parentEntityId: input.parent?.entityId ?? null,
      beforeSnapshot,
      afterSnapshot,
      changedFields: [...new Set(input.changedFields)].sort(),
      requestId,
      requestMethod: request.method ?? null,
      requestPath: request.path ?? null,
      userAgent: null,
      clientIp: null,
      result: AuditResult.SUCCEEDED,
      failureCode: null,
      metadataVersion: 'v1',
      metadata,
    }));
  }
}
