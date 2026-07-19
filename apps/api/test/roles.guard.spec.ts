import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';

import type { AuthenticatedRequest } from '@api/common/auth/authenticated-request';
import { RolesGuard } from '@api/common/auth/roles.guard';
import { REQUIRED_ROLES } from '@api/common/auth/roles.decorator';
import {
  InsufficientRoleException,
  InvalidAccessTokenException,
} from '@api/modules/auth/auth.exceptions';
import { UserRole } from '@api/modules/users/entities/user.enums';

function createContext(
  request: AuthenticatedRequest,
  roles?: readonly UserRole[],
): ExecutionContext {
  const handler = (): void => undefined;
  const controller = class TestController {};

  if (roles !== undefined) {
    Reflect.defineMetadata(REQUIRED_ROLES, roles, handler);
  }

  return {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function request(role?: UserRole): AuthenticatedRequest {
  return {
    headers: {},
    method: 'GET',
    url: '/test',
    ...(role === undefined ? {} : { principal: { userId: '1', sessionId: '10', role } }),
  };
}

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  it('allows a route with no role metadata', () => {
    expect(guard.canActivate(createContext(request()))).toBe(true);
  });

  it('allows an administrator on an ADMIN route', () => {
    expect(guard.canActivate(createContext(request(UserRole.ADMIN), [UserRole.ADMIN]))).toBe(true);
  });

  it('rejects a user without the required role', () => {
    expect(() =>
      guard.canActivate(createContext(request(UserRole.USER), [UserRole.ADMIN])),
    ).toThrow(InsufficientRoleException);
  });

  it('supports multiple permitted roles', () => {
    expect(
      guard.canActivate(createContext(request(UserRole.USER), [UserRole.USER, UserRole.ADMIN])),
    ).toBe(true);
  });

  it('rejects role metadata without an authenticated principal', () => {
    expect(() => guard.canActivate(createContext(request(), [UserRole.ADMIN]))).toThrow(
      InvalidAccessTokenException,
    );
  });
});
