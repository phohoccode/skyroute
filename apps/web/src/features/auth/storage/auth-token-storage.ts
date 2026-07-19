import type { AuthTokens } from '../types';

const accessTokenKey = 'skyroute.access-token';
const refreshTokenKey = 'skyroute.refresh-token';

export type AuthTokenStorage = Readonly<{
  clear(): void;
  read(): AuthTokens | null;
  write(tokens: AuthTokens): void;
}>;

function getSessionStorage(): Storage | null {
  return typeof window === 'undefined' ? null : window.sessionStorage;
}

export const authTokenStorage: AuthTokenStorage = {
  clear(): void {
    const storage = getSessionStorage();
    storage?.removeItem(accessTokenKey);
    storage?.removeItem(refreshTokenKey);
  },

  read(): AuthTokens | null {
    const storage = getSessionStorage();

    if (storage === null) {
      return null;
    }

    const accessToken = storage.getItem(accessTokenKey);
    const refreshToken = storage.getItem(refreshTokenKey);

    return accessToken !== null && refreshToken !== null ? { accessToken, refreshToken } : null;
  },

  write(tokens: AuthTokens): void {
    const storage = getSessionStorage();
    storage?.setItem(accessTokenKey, tokens.accessToken);
    storage?.setItem(refreshTokenKey, tokens.refreshToken);
  },
};
