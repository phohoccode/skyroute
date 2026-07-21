import { ServiceUnavailableException } from '@nestjs/common';

import { API_ERROR_CODES, type ApiErrorCode } from '@api/common/http/api-error-response';

export class AdminAuditWriteFailedException extends ServiceUnavailableException {
  public constructor(code: ApiErrorCode = API_ERROR_CODES.ADMIN_AUDIT_WRITE_FAILED) {
    super({ code, message: 'The administrative change could not be recorded safely' });
  }
}
