import { describe, expect, it, vi } from 'vitest';
import type { Repository, SelectQueryBuilder } from 'typeorm';

import { AuditReadService } from '@api/modules/audit/audit-read.service';
import { AuditLog } from '@api/modules/audit/entities/audit-log.entity';
import {
  AuditAction,
  AuditEntityType,
  AuditResult,
} from '@api/modules/audit/entities/audit-log.enums';
import { UserRole, UserStatus } from '@api/modules/users/entities/user.enums';

function auditRow(): AuditLog {
  return Object.assign(new AuditLog(), {
    action: AuditAction.USER_LOCKED,
    actorIdentifier: 'admin@example.test',
    actorRole: UserRole.ADMIN,
    actorStatus: UserStatus.ACTIVE,
    actorUserId: '1',
    afterSnapshot: { version: 1, fields: { status: 'LOCKED' } },
    beforeSnapshot: { version: 1, fields: { status: 'ACTIVE' } },
    changedFields: ['status'],
    createdAt: new Date('2026-07-22T00:00:00.000Z'),
    entityId: '2',
    entityType: AuditEntityType.USER,
    id: '10',
    metadata: { version: 1, fields: { note: 'Policy' } },
    metadataVersion: 'v1',
    parentEntityId: null,
    parentEntityType: null,
    requestId: 'request-1',
    requestMethod: 'POST',
    requestPath: '/admin/users/2/actions/lock',
    result: AuditResult.SUCCEEDED,
  });
}

describe('AuditReadService', () => {
  it('returns paginated summaries without full snapshots', async () => {
    const andWhere = vi.fn().mockReturnThis();
    const builder = {
      addOrderBy: vi.fn().mockReturnThis(),
      andWhere,
      getManyAndCount: vi.fn().mockResolvedValue([[auditRow()], 1]),
      orderBy: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      take: vi.fn().mockReturnThis(),
    } as unknown as SelectQueryBuilder<AuditLog>;
    const repository = {
      createQueryBuilder: vi.fn().mockReturnValue(builder),
    } as unknown as Repository<AuditLog>;
    const service = new AuditReadService(repository);

    const result = await service.list({ page: 1, pageSize: 25, changedField: 'status' });

    expect(result.items[0]).not.toHaveProperty('beforeSnapshot');
    expect(result.items[0]).not.toHaveProperty('afterSnapshot');
    expect(result.items[0]).toMatchObject({ id: '10', snapshots: { before: { isPresent: true } } });
    expect(andWhere).toHaveBeenCalledWith('JSON_CONTAINS(audit.changed_fields, :changedField)', {
      changedField: '"status"',
    });
  });

  it('redacts an unsafe legacy fixture on detail without modifying the stored row', async () => {
    const row = auditRow();
    row.afterSnapshot = { fields: { status: 'LOCKED', refreshToken: 'legacy-secret' } };
    const repository = {
      findOne: vi.fn().mockResolvedValue(row),
    } as unknown as Repository<AuditLog>;
    const service = new AuditReadService(repository);

    const result = await service.get('10');

    expect(result.after).toEqual({ fields: { refreshToken: '[REDACTED]', status: 'LOCKED' } });
    expect(result.redaction).toEqual({ applied: true, paths: ['fields.refreshToken'] });
    expect(row.afterSnapshot).toEqual({
      fields: { status: 'LOCKED', refreshToken: 'legacy-secret' },
    });
  });
});
