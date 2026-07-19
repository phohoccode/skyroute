import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export const healthConfig = registerAs('health', () => {
  const environment = parseApplicationEnvironment(process.env);

  return {
    timeoutMs: environment.HEALTH_CHECK_TIMEOUT_MS,
  } as const;
});
