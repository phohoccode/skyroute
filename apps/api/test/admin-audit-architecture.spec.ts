import 'reflect-metadata';

import { describe, expect, it } from 'vitest';

import { auditActionCatalog } from '../src/modules/audit/audit-action.catalog';
import {
  ADMIN_SENSITIVE_ACTION,
  AdminSensitiveAction,
} from '../src/modules/audit/admin-sensitive-action.decorator';
import { AuditAction } from '../src/modules/audit/entities/audit-log.enums';
import { AdminSensitiveActionGuard } from '../src/modules/audit/admin-sensitive-action.guard';
import { AdminAuditWriteFailedException } from '../src/modules/audit/audit.exceptions';
import {
  ADMIN_READ_ONLY_OPERATION,
  AdminReadOnlyOperation,
} from '../src/modules/audit/admin-read-only-operation.decorator';

class DecoratedFixture {
  @AdminSensitiveAction(AuditAction.USER_STATUS_CHANGED)
  public execute(this: void): void {}
}

class ReadOnlyFixture {
  @AdminReadOnlyOperation()
  public preview(this: void): void {}
}

describe('admin audit architecture', () => {
  it('registers every supported sensitive action with transaction and snapshot requirements', () => {
    expect([...auditActionCatalog.keys()].sort()).toEqual(Object.values(AuditAction).sort());
    for (const definition of auditActionCatalog.values()) {
      expect(definition.requiresSnapshots).toBe(true);
      expect(definition.requiresTransaction).toBe(true);
    }
  });

  it('exposes decorator metadata for future admin mutation endpoints', () => {
    expect(Reflect.getMetadata(ADMIN_SENSITIVE_ACTION, DecoratedFixture.prototype.execute)).toBe(
      AuditAction.USER_STATUS_CHANGED,
    );
  });

  it('rejects an undecorated write under the admin namespace before its handler can run', () => {
    const guard = new AdminSensitiveActionGuard({
      getAllAndOverride: () => undefined,
    } as never);
    expect(() =>
      guard.canActivate({
        getType: () => 'http',
        switchToHttp: () => ({
          getRequest: () => ({ method: 'PATCH', path: '/admin/users/1', url: '/admin/users/1' }),
        }),
        getClass: () => DecoratedFixture,
        getHandler: () => DecoratedFixture.prototype.execute,
      } as never),
    ).toThrow(AdminAuditWriteFailedException);
  });

  it('allows only explicitly marked compute-only POST previews without mutation audit metadata', () => {
    expect(Reflect.getMetadata(ADMIN_READ_ONLY_OPERATION, ReadOnlyFixture.prototype.preview)).toBe(
      true,
    );
    const guard = new AdminSensitiveActionGuard({
      getAllAndOverride: (key: string) => (key === ADMIN_READ_ONLY_OPERATION ? true : undefined),
    } as never);
    expect(
      guard.canActivate({
        getType: () => 'http',
        switchToHttp: () => ({
          getRequest: () => ({
            method: 'POST',
            path: '/admin/restricted-zones/import/preview',
            url: '/admin/restricted-zones/import/preview',
          }),
        }),
        getClass: () => ReadOnlyFixture,
        getHandler: () => ReadOnlyFixture.prototype.preview,
      } as never),
    ).toBe(true);
  });
});
