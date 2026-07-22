import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';

import { ALLOW_REVOKED_SESSION } from '@api/common/auth/allow-revoked-session.decorator';
import { AccessTokenAuthGuard } from '@api/common/auth/access-token-auth.guard';
import type { AuthenticatedRequest } from '@api/common/auth/authenticated-request';
import { IS_PUBLIC_ROUTE } from '@api/common/auth/public.decorator';
import {
  AccountArchivedException,
  AccountLockedException,
  InvalidAccessTokenException,
} from '@api/modules/auth/auth.exceptions';
import type { RefreshSessionService } from '@api/modules/auth/services/refresh-session.service';
import type { TokenService } from '@api/modules/auth/services/token.service';
import { UserRole, UserStatus } from '@api/modules/users/entities/user.enums';

const claims = { userId: '1', sessionId: '10', role: UserRole.USER };

function createContext(request: AuthenticatedRequest): ExecutionContext {
  const handler = (): void => undefined;
  const controller = class TestController {};

  return {
    getType: () => 'http',
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function createRequest(authorization: string | undefined): AuthenticatedRequest {
  return {
    headers: { authorization },
    method: 'GET',
    url: '/protected',
  };
}

function createGuard(
  verify: ReturnType<typeof vi.fn<TokenService['verifyAccessToken']>>,
  getAccessSession: ReturnType<typeof vi.fn<RefreshSessionService['getAccessSession']>>,
): AccessTokenAuthGuard {
  return new AccessTokenAuthGuard(
    new Reflector(),
    { verifyAccessToken: verify } as unknown as TokenService,
    { getAccessSession } as unknown as RefreshSessionService,
  );
}

describe('AccessTokenAuthGuard', () => {
  it('verifies a token and attaches a safe current principal', async () => {
    const verify = vi.fn<TokenService['verifyAccessToken']>().mockReturnValue(claims);
    const getAccessSession = vi.fn<RefreshSessionService['getAccessSession']>().mockResolvedValue({
      session: { id: '10' },
      user: { id: '1', role: UserRole.USER, status: UserStatus.ACTIVE },
    } as Awaited<ReturnType<RefreshSessionService['getAccessSession']>>);
    const request = createRequest('Bearer valid-token');

    await expect(
      createGuard(verify, getAccessSession).canActivate(createContext(request)),
    ).resolves.toBe(true);
    expect(verify).toHaveBeenCalledWith('Bearer valid-token');
    expect(getAccessSession).toHaveBeenCalledWith(claims, true);
    expect(request.principal).toEqual({ userId: '1', sessionId: '10', role: UserRole.USER });
    expect(request.principal).not.toHaveProperty('passwordHash');
  });

  it('does not accept an access token from the query string', async () => {
    const verify = vi.fn<TokenService['verifyAccessToken']>().mockImplementation((): never => {
      throw new InvalidAccessTokenException();
    });
    const getAccessSession = vi.fn<RefreshSessionService['getAccessSession']>();
    const request = createRequest(undefined);
    request.url = '/protected?access_token=query-token-must-be-ignored';

    await expect(
      createGuard(verify, getAccessSession).canActivate(createContext(request)),
    ).rejects.toBeInstanceOf(InvalidAccessTokenException);
    expect(verify).toHaveBeenCalledWith(undefined);
    expect(getAccessSession).not.toHaveBeenCalled();
  });

  it('skips authentication only for routes with explicit public metadata', async () => {
    const verify = vi.fn<TokenService['verifyAccessToken']>();
    const getAccessSession = vi.fn<RefreshSessionService['getAccessSession']>();
    const request = createRequest(undefined);
    const context = createContext(request);
    Reflect.defineMetadata(IS_PUBLIC_ROUTE, true, context.getHandler());

    await expect(createGuard(verify, getAccessSession).canActivate(context)).resolves.toBe(true);
    expect(verify).not.toHaveBeenCalled();
    expect(getAccessSession).not.toHaveBeenCalled();
  });

  it('allows a revoked session only on an explicitly idempotent route', async () => {
    const verify = vi.fn<TokenService['verifyAccessToken']>().mockReturnValue(claims);
    const getAccessSession = vi.fn<RefreshSessionService['getAccessSession']>().mockResolvedValue({
      session: { id: '10' },
      user: { id: '1', role: UserRole.USER, status: UserStatus.ACTIVE },
    } as Awaited<ReturnType<RefreshSessionService['getAccessSession']>>);
    const context = createContext(createRequest('Bearer previously-revoked-token'));
    Reflect.defineMetadata(ALLOW_REVOKED_SESSION, true, context.getHandler());

    await expect(createGuard(verify, getAccessSession).canActivate(context)).resolves.toBe(true);
    expect(getAccessSession).toHaveBeenCalledWith(claims, false);
  });

  it.each([
    'missing authorization header',
    'non-Bearer authorization header',
    'malformed token',
    'expired token',
    'invalid signature',
    'invalid signing algorithm',
    'missing subject, session, or role claim',
  ])('returns the normalized authentication error for %s', async () => {
    const verify = vi.fn<TokenService['verifyAccessToken']>().mockImplementation((): never => {
      throw new InvalidAccessTokenException();
    });
    const getAccessSession = vi.fn<RefreshSessionService['getAccessSession']>();

    await expect(
      createGuard(verify, getAccessSession).canActivate(createContext(createRequest(undefined))),
    ).rejects.toBeInstanceOf(InvalidAccessTokenException);
    expect(getAccessSession).not.toHaveBeenCalled();
  });

  it.each([
    'missing session',
    'revoked session',
    'expired session',
    'session belonging to another user',
    'missing user',
  ])('rejects %s through the shared session validation', async () => {
    const verify = vi.fn<TokenService['verifyAccessToken']>().mockReturnValue(claims);
    const getAccessSession = vi
      .fn<RefreshSessionService['getAccessSession']>()
      .mockRejectedValue(new InvalidAccessTokenException());

    await expect(
      createGuard(verify, getAccessSession).canActivate(
        createContext(createRequest('Bearer token')),
      ),
    ).rejects.toBeInstanceOf(InvalidAccessTokenException);
  });

  it.each([
    [UserStatus.LOCKED, AccountLockedException],
    [UserStatus.ARCHIVED, AccountArchivedException],
  ])('preserves account-state rejection for %s users', async (_status, exception) => {
    const verify = vi.fn<TokenService['verifyAccessToken']>().mockReturnValue(claims);
    const getAccessSession = vi
      .fn<RefreshSessionService['getAccessSession']>()
      .mockRejectedValue(new exception());

    await expect(
      createGuard(verify, getAccessSession).canActivate(
        createContext(createRequest('Bearer token')),
      ),
    ).rejects.toBeInstanceOf(exception);
  });

  it('rejects a token role that no longer matches the current account role', async () => {
    const verify = vi.fn<TokenService['verifyAccessToken']>().mockReturnValue(claims);
    const getAccessSession = vi.fn<RefreshSessionService['getAccessSession']>().mockResolvedValue({
      session: { id: '10' },
      user: { id: '1', role: UserRole.ADMIN, status: UserStatus.ACTIVE },
    } as Awaited<ReturnType<RefreshSessionService['getAccessSession']>>);

    await expect(
      createGuard(verify, getAccessSession).canActivate(
        createContext(createRequest('Bearer token')),
      ),
    ).rejects.toBeInstanceOf(InvalidAccessTokenException);
  });
});
