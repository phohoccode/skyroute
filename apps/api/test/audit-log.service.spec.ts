import { describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';

import { CorrelationContextService } from '../src/common/context/correlation-context.service';
import { AdminAuditWriteFailedException } from '../src/modules/audit/audit.exceptions';
import { AuditLogService } from '../src/modules/audit/audit-log.service';
import { AuditAction, AuditEntityType } from '../src/modules/audit/entities/audit-log.enums';
import type { User } from '../src/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '../src/modules/users/entities/user.enums';

function createManager(
  insert = vi.fn().mockResolvedValue(undefined),
  findOne = vi.fn(),
): EntityManager {
  const actor = {
    id: '42',
    email: 'admin@example.test',
    role: UserRole.ADMIN,
    status: UserStatus.ACTIVE,
  } as User;
  findOne.mockResolvedValue(actor);
  return {
    getRepository: vi.fn().mockReturnValue({
      findOne,
      insert,
    }),
  } as unknown as EntityManager;
}

const command = {
  action: AuditAction.USER_STATUS_CHANGED,
  entityType: AuditEntityType.USER,
  entityId: '100',
  before: { status: 'ACTIVE' },
  after: { status: 'LOCKED' },
  changedFields: ['status'],
} as const;

describe('AuditLogService', () => {
  it('persists actor, snapshots and request context through the supplied transaction manager', async () => {
    const context = new CorrelationContextService();
    const insert = vi.fn().mockResolvedValue(undefined);
    const findOne = vi.fn();
    const manager = createManager(insert, findOne);
    const service = new AuditLogService({} as DataSource, context);

    await context.runRequest(
      { correlationId: 'audit-request-1', method: 'PATCH', path: '/admin/users/100' },
      () =>
        service.recordSuccess(
          manager,
          { userId: '42', sessionId: 'session', role: UserRole.ADMIN },
          command,
        ),
    );

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: '42',
        action: AuditAction.USER_STATUS_CHANGED,
        requestId: 'audit-request-1',
        requestMethod: 'PATCH',
        requestPath: '/admin/users/100',
        changedFields: ['status'],
      }),
    );
  });

  it('rolls a required mutation back when recording the audit row fails', async () => {
    let committed = false;
    const manager = createManager(vi.fn().mockRejectedValue(new Error('database unavailable')));
    const dataSource = {
      transaction: async (callback: (transactionManager: EntityManager) => Promise<string>) => {
        const result = await callback(manager);
        committed = true;
        return result;
      },
    } as unknown as DataSource;
    const service = new AuditLogService(dataSource, new CorrelationContextService());

    await expect(
      service.executeRequired(
        { userId: '42', sessionId: 'session', role: UserRole.ADMIN },
        command,
        () => Promise.resolve('business mutation'),
      ),
    ).rejects.toBeInstanceOf(AdminAuditWriteFailedException);
    expect(committed).toBe(false);
  });

  it('writes multiple required audit rows with one actor lookup and one insert', async () => {
    const insert = vi.fn().mockResolvedValue(undefined);
    const findOne = vi.fn();
    const manager = createManager(insert, findOne);
    const transaction = vi.fn((callback: (transactionManager: EntityManager) => Promise<string>) =>
      callback(manager),
    );
    const service = new AuditLogService(
      { transaction } as unknown as DataSource,
      new CorrelationContextService(),
    );

    await expect(
      service.executeRequiredWithAudits(
        { userId: '42', sessionId: 'session', role: UserRole.ADMIN },
        () =>
          Promise.resolve({
            result: 'bulk mutation',
            audits: [command, { ...command, entityId: '101' }],
          }),
      ),
    ).resolves.toBe('bulk mutation');

    expect(findOne).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith([
      expect.objectContaining({ entityId: '100' }),
      expect.objectContaining({ entityId: '101' }),
    ]);
  });
});
