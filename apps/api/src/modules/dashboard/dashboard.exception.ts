import { InternalServerErrorException } from '@nestjs/common';

import { API_ERROR_CODES } from '@api/common/http/api-error-response';

export class DashboardLoadFailedException extends InternalServerErrorException {
  public constructor() {
    super({
      code: API_ERROR_CODES.DASHBOARD_LOAD_FAILED,
      message: 'Dashboard data could not be loaded. Try again.',
    });
  }
}
