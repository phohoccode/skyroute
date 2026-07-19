import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import {
  InsufficientRoleException,
  InvalidAccessTokenException,
} from '@api/modules/auth/auth.exceptions';

import type { AuthenticatedRequest } from './authenticated-request';
import { REQUIRED_ROLES } from './roles.decorator';
import type { UserRole } from '@api/modules/users/entities/user.enums';

@Injectable()
export class RolesGuard implements CanActivate {
  public constructor(private readonly reflector: Reflector) {}

  public canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<readonly UserRole[]>(REQUIRED_ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (requiredRoles === undefined || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const principal = request.principal;

    if (principal === undefined) {
      throw new InvalidAccessTokenException();
    }

    if (!requiredRoles.includes(principal.role)) {
      throw new InsufficientRoleException();
    }

    return true;
  }
}
