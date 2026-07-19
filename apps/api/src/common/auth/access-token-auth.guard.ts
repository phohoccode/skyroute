import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ALLOW_REVOKED_SESSION } from './allow-revoked-session.decorator';
import type { AuthenticatedRequest } from './authenticated-request';
import { IS_PUBLIC_ROUTE } from './public.decorator';
import { InvalidAccessTokenException } from '@api/modules/auth/auth.exceptions';
import { RefreshSessionService } from '@api/modules/auth/services/refresh-session.service';
import { TokenService } from '@api/modules/auth/services/token.service';

@Injectable()
export class AccessTokenAuthGuard implements CanActivate {
  public constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly refreshSessions: RefreshSessionService,
  ) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http' || this.isPublicRoute(context)) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const claims = this.tokens.verifyAccessToken(request.headers.authorization);
    const activeSession = await this.refreshSessions.getAccessSession(
      claims,
      !this.allowsRevokedSession(context),
    );

    if (claims.role !== activeSession.user.role) {
      throw new InvalidAccessTokenException();
    }

    request.principal = {
      userId: activeSession.user.id,
      sessionId: activeSession.session.id,
      role: activeSession.user.role,
    };

    return true;
  }

  private allowsRevokedSession(context: ExecutionContext): boolean {
    return (
      this.reflector.getAllAndOverride<boolean>(ALLOW_REVOKED_SESSION, [
        context.getHandler(),
        context.getClass(),
      ]) === true
    );
  }

  private isPublicRoute(context: ExecutionContext): boolean {
    return (
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_ROUTE, [
        context.getHandler(),
        context.getClass(),
      ]) === true
    );
  }
}
