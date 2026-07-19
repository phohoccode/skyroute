import type { UserRole } from '@api/modules/users/entities/user.enums';

export type AuthenticatedPrincipal = Readonly<{
  role: UserRole;
  sessionId: string;
  userId: string;
}>;
