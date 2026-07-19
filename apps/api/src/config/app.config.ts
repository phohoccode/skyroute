import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export const appConfig = registerAs('app', () => {
  const environment = parseApplicationEnvironment(process.env);

  return {
    nodeEnvironment: environment.NODE_ENV,
    port: environment.API_PORT,
    webOrigin: environment.WEB_ORIGIN,
  } as const;
});
