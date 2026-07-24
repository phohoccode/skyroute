import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';

import { Roles } from '@api/common/auth/roles.decorator';
import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';
import { UserRole } from '@api/modules/users/entities/user.enums';

import { AdminOperationsService } from './admin-operations.service';

const operationsQuerySchema = z
  .object({
    refresh: z
      .enum(['false', 'true'])
      .transform((value) => value === 'true')
      .default(false),
  })
  .strict();

@Controller('admin/operations')
@Roles(UserRole.ADMIN)
export class AdminOperationsController {
  public constructor(private readonly operations: AdminOperationsService) {}

  @Get()
  public get(
    @Query(new ZodValidationPipe(operationsQuerySchema))
    query: z.output<typeof operationsQuerySchema>,
  ) {
    return this.operations.get(query.refresh);
  }
}
