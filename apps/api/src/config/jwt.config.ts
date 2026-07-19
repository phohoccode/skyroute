import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export const jwtConfig = registerAs('jwt', () => {
  const environment = parseApplicationEnvironment(process.env);

  return {
    accessSecret: environment.JWT_ACCESS_SECRET,
    accessTtlSeconds: environment.JWT_ACCESS_TTL_SECONDS,
    refreshTtlSeconds: environment.REFRESH_TOKEN_TTL_SECONDS,
  };
});
