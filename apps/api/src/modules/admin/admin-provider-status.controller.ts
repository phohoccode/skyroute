import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';

import { Roles } from '@api/common/auth/roles.decorator';
import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';
import { UserRole } from '@api/modules/users/entities/user.enums';

import { AdminProviderStatusService } from './admin-provider-status.service';

const providerStatusQuerySchema = z
  .object({
    refresh: z
      .enum(['false', 'true'])
      .transform((value) => value === 'true')
      .default(false),
  })
  .strict();
type ProviderStatusQuery = z.output<typeof providerStatusQuerySchema>;

@Controller('admin/provider-status')
@Roles(UserRole.ADMIN)
export class AdminProviderStatusController {
  public constructor(private readonly status: AdminProviderStatusService) {}

  @Get()
  public get(@Query(new ZodValidationPipe(providerStatusQuerySchema)) query: ProviderStatusQuery) {
    return this.status.get(query.refresh);
  }
}
