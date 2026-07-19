import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export const redisConfig = registerAs('redis', () => {
  const environment = parseApplicationEnvironment(process.env);

  return {
    host: environment.REDIS_HOST,
    port: environment.REDIS_PORT,
  } as const;
});
