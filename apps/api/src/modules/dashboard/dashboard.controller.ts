import { Controller, Get } from '@nestjs/common';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import { CurrentPrincipal } from '@api/common/auth/current-principal.decorator';

import type { DashboardResponse } from './dashboard.contract';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  public constructor(private readonly dashboard: DashboardService) {}

  @Get()
  public get(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<DashboardResponse> {
    return this.dashboard.get(principal);
  }
}
