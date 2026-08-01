export const userRoles = ['USER', 'ADMIN'] as const;

export type UserRole = (typeof userRoles)[number];

export type CurrentUser = Readonly<{
  createdAt: string;
  displayName: string;
  email: string;
  id: string;
  lastLoginAt: string | null;
  role: UserRole;
  status: 'ACTIVE' | 'LOCKED' | 'ARCHIVED';
  updatedAt: string;
}>;

export type AuthenticationResponse = Readonly<{
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  tokenType: 'Bearer';
  user: Pick<CurrentUser, 'displayName' | 'email' | 'id' | 'role' | 'status'>;
}>;

export type AuthTokens = Readonly<{
  accessToken: string;
  refreshToken: string;
}>;

export type AuthState =
  | Readonly<{ status: 'loading'; user: null }>
  | Readonly<{
      reason?: 'PASSWORD_CHANGED' | 'SESSION_EXPIRED';
      status: 'unauthenticated';
      user: null;
    }>
  | Readonly<{
      reason: 'API_UNAVAILABLE' | 'NETWORK_UNAVAILABLE';
      status: 'unavailable';
      user: null;
    }>
  | Readonly<{ status: 'authenticated'; user: CurrentUser }>;

export type LoginInput = Readonly<{
  email: string;
  password: string;
}>;

export type RegisterInput = Readonly<{
  displayName: string;
  email: string;
  password: string;
}>;

export type ChangePasswordInput = Readonly<{
  currentPassword: string;
  newPassword: string;
}>;

export type UpdateProfileInput = Readonly<{
  displayName: string;
}>;

export type SuccessfulActionResponse = Readonly<{
  success: true;
}>;
