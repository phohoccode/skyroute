import { registerAs } from '@nestjs/config';

import { parseApplicationEnvironment } from './environment';

export const appConfig = registerAs('app', () => {
  const environment = parseApplicationEnvironment(process.env);

  return {
    hstsEnabled: environment.SECURITY_HSTS_ENABLED,
    nodeEnvironment: environment.NODE_ENV,
    port: environment.API_PORT,
    trustProxyHops: environment.TRUST_PROXY_HOPS,
    webOrigins: environment.WEB_ORIGIN ?? [],
  } as const;
});
