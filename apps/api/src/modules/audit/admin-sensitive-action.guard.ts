import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { API_ERROR_CODES } from '@api/common/http/api-error-response';

import { getAuditActionDefinition } from './audit-action.catalog';
import { ADMIN_READ_ONLY_OPERATION } from './admin-read-only-operation.decorator';
import { ADMIN_SENSITIVE_ACTION } from './admin-sensitive-action.decorator';
import { AdminAuditWriteFailedException } from './audit.exceptions';
import type { AuditAction } from './entities/audit-log.enums';

type AdminRequest = Readonly<{ method: string; path?: string; url: string }>;

const mutationMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

@Injectable()
export class AdminSensitiveActionGuard implements CanActivate {
  public constructor(private readonly reflector: Reflector) {}

  public canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<AdminRequest>();
    const path = request.path ?? request.url.split('?', 1)[0];
    if (!path.startsWith('/admin') || !mutationMethods.has(request.method)) return true;

    const readOnly = this.reflector.getAllAndOverride<boolean | undefined>(
      ADMIN_READ_ONLY_OPERATION,
      [context.getHandler(), context.getClass()],
    );
    if (readOnly === true) return true;

    const action = this.reflector.getAllAndOverride<AuditAction | undefined>(
      ADMIN_SENSITIVE_ACTION,
      [context.getHandler(), context.getClass()],
    );
    if (action === undefined) {
      throw new AdminAuditWriteFailedException(API_ERROR_CODES.ADMIN_AUDIT_REQUIRED);
    }
    getAuditActionDefinition(action);
    return true;
  }
}
