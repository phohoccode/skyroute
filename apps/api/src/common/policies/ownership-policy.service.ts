import { Injectable } from '@nestjs/common';

import { OwnershipForbiddenException } from '@api/modules/auth/auth.exceptions';
import { UserRole } from '@api/modules/users/entities/user.enums';

import type { AuthenticatedPrincipal } from '../auth/authenticated-principal';
import type { OwnedResource } from './owned-resource';

export type OwnershipPolicyOptions = Readonly<{
  allowAdminBypass?: boolean;
}>;

@Injectable()
export class OwnershipPolicyService {
  public canAccess(
    principal: AuthenticatedPrincipal,
    resource: OwnedResource,
    options: OwnershipPolicyOptions = {},
  ): boolean {
    return (
      this.isOwner(principal, resource) ||
      (options.allowAdminBypass === true && principal.role === UserRole.ADMIN)
    );
  }

  public assertCanAccess(
    principal: AuthenticatedPrincipal,
    resource: OwnedResource,
    options: OwnershipPolicyOptions = {},
  ): void {
    if (!this.canAccess(principal, resource, options)) {
      throw new OwnershipForbiddenException();
    }
  }

  private isOwner(principal: AuthenticatedPrincipal, resource: OwnedResource): boolean {
    return String(resource.ownerId) === principal.userId;
  }
}
