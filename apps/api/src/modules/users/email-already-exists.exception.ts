import { ConflictException } from '@nestjs/common';

import { API_ERROR_CODES } from '@api/common/http/api-error-response';

export class EmailAlreadyExistsException extends ConflictException {
  public constructor() {
    super({
      code: API_ERROR_CODES.EMAIL_ALREADY_EXISTS,
      message: 'An account with this email already exists',
    });
  }
}
