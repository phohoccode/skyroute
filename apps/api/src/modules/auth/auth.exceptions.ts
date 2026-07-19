import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';

import { API_ERROR_CODES } from '@api/common/http/api-error-response';
import { UserStatus } from '@api/modules/users/entities/user.enums';

export class InvalidCredentialsException extends UnauthorizedException {
  public constructor() {
    super({
      code: API_ERROR_CODES.INVALID_CREDENTIALS,
      message: 'Invalid email or password',
    });
  }
}

export class InvalidAccessTokenException extends UnauthorizedException {
  public constructor() {
    super({
      code: API_ERROR_CODES.INVALID_ACCESS_TOKEN,
      message: 'Access token is invalid',
    });
  }
}

export class InsufficientRoleException extends ForbiddenException {
  public constructor() {
    super({
      code: API_ERROR_CODES.INSUFFICIENT_ROLE,
      message: 'This account does not have the required role',
    });
  }
}

export class OwnershipForbiddenException extends ForbiddenException {
  public constructor() {
    super({
      code: API_ERROR_CODES.FORBIDDEN,
      message: 'You do not have access to this resource',
    });
  }
}

export class InvalidCurrentPasswordException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.INVALID_CURRENT_PASSWORD,
      message: 'Current password is incorrect',
    });
  }
}

export class PasswordReuseNotAllowedException extends BadRequestException {
  public constructor() {
    super({
      code: API_ERROR_CODES.PASSWORD_REUSE_NOT_ALLOWED,
      message: 'New password must be different from the current password',
    });
  }
}

export class AccountLockedException extends ForbiddenException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ACCOUNT_LOCKED,
      message: 'This account is locked',
    });
  }
}

export class AccountArchivedException extends ForbiddenException {
  public constructor() {
    super({
      code: API_ERROR_CODES.ACCOUNT_ARCHIVED,
      message: 'This account is archived',
    });
  }
}

export class InvalidRefreshTokenException extends UnauthorizedException {
  public constructor() {
    super({
      code: API_ERROR_CODES.INVALID_REFRESH_TOKEN,
      message: 'Refresh token is invalid',
    });
  }
}

export class ExpiredRefreshTokenException extends UnauthorizedException {
  public constructor() {
    super({
      code: API_ERROR_CODES.REFRESH_TOKEN_EXPIRED,
      message: 'Refresh token has expired',
    });
  }
}

export class RevokedRefreshTokenException extends UnauthorizedException {
  public constructor() {
    super({
      code: API_ERROR_CODES.REFRESH_TOKEN_REVOKED,
      message: 'Refresh token has been revoked',
    });
  }
}

export function assertUserCanAuthenticate(status: UserStatus): void {
  if (status === UserStatus.LOCKED) {
    throw new AccountLockedException();
  }

  if (status === UserStatus.ARCHIVED) {
    throw new AccountArchivedException();
  }
}
