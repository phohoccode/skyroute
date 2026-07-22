import { Controller, Get, Param, Query } from '@nestjs/common';

import { Roles } from '@api/common/auth/roles.decorator';
import { ZodValidationPipe } from '@api/common/http/zod-validation.pipe';
import { UserRole } from '@api/modules/users/entities/user.enums';

import { assertAuditId, auditListQuerySchema, type AuditListQuery } from './audit-read.dto';
import { AuditReadService } from './audit-read.service';

@Controller('admin/audit')
@Roles(UserRole.ADMIN)
export class AuditReadController {
  public constructor(private readonly audit: AuditReadService) {}

  @Get()
  public list(@Query(new ZodValidationPipe(auditListQuerySchema)) query: AuditListQuery) {
    return this.audit.list(query);
  }

  @Get('options')
  public options() {
    return this.audit.options();
  }

  @Get(':id')
  public get(@Param('id') id: string) {
    return this.audit.get(assertAuditId(id));
  }
}
