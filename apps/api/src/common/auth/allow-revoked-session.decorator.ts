import { SetMetadata } from '@nestjs/common';

export const ALLOW_REVOKED_SESSION = 'skyroute:allowRevokedSession';

// Logout remains idempotent while every other protected route requires an active session.
export const AllowRevokedSession = (): MethodDecorator & ClassDecorator =>
  SetMetadata(ALLOW_REVOKED_SESSION, true);
