import type { INestApplication } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';

import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import { appConfig } from '@api/config/app.config';
import { createCorsOptions } from '@api/config/cors.config';

export function configureApiApplication(app: INestApplication): ConfigType<typeof appConfig> {
  const logger = app.get(StructuredLoggerService);
  const config = app.get<ConfigType<typeof appConfig>>(appConfig.KEY);
  const expressApplication = app.getHttpAdapter().getInstance() as {
    disable(setting: string): void;
    set(setting: string, value: number): void;
  };

  app.useLogger(logger);
  expressApplication.disable('x-powered-by');
  if (config.trustProxyHops > 0) expressApplication.set('trust proxy', config.trustProxyHops);
  const cors = createCorsOptions(config.webOrigins);
  if (cors !== undefined) app.enableCors(cors);
  app.flushLogs();

  return config;
}
