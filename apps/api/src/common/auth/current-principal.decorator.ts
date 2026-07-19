import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

import { InvalidAccessTokenException } from '@api/modules/auth/auth.exceptions';

import type { AuthenticatedPrincipal } from './authenticated-principal';
import type { AuthenticatedRequest } from './authenticated-request';

export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedPrincipal => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (request.principal === undefined) {
      throw new InvalidAccessTokenException();
    }

    return request.principal;
  },
);
