import { Controller, Get } from '@nestjs/common';

import { CurrentPrincipal } from '@api/common/auth/current-principal.decorator';
import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { Roles } from '@api/common/auth/roles.decorator';
import { UserRole } from '@api/modules/users/entities/user.enums';

@Controller('admin')
@Roles(UserRole.ADMIN)
export class AdminController {
  @Get('me')
  public getCurrentAdmin(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
  ): Readonly<{ role: UserRole.ADMIN; userId: string }> {
    return { role: UserRole.ADMIN, userId: principal.userId };
  }
}
