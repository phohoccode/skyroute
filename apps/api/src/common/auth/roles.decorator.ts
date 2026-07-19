import { SetMetadata } from '@nestjs/common';

import type { UserRole } from '@api/modules/users/entities/user.enums';

export const REQUIRED_ROLES = 'skyroute:requiredRoles';

export const Roles = (...roles: readonly UserRole[]): MethodDecorator & ClassDecorator =>
  SetMetadata(REQUIRED_ROLES, roles);
