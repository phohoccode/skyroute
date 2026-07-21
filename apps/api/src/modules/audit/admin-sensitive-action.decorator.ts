import { SetMetadata } from '@nestjs/common';

import type { AuditAction } from './entities/audit-log.enums';

export const ADMIN_SENSITIVE_ACTION = 'skyroute:adminSensitiveAction';

export const AdminSensitiveAction = (action: AuditAction): MethodDecorator =>
  SetMetadata(ADMIN_SENSITIVE_ACTION, action);
