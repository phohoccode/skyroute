import { NestFactory } from '@nestjs/core';
import type { ConfigType } from '@nestjs/config';

import { AppModule } from '@api/app.module';
import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import { appConfig } from '@api/config/app.config';
import { createCorsOptions } from '@api/config/cors.config';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const logger = app.get(StructuredLoggerService);
  const config = app.get<ConfigType<typeof appConfig>>(appConfig.KEY);

  app.useLogger(logger);
  const cors = createCorsOptions(config.webOrigin);

  if (cors !== undefined) {
    app.enableCors(cors);
  }

  app.flushLogs();
  app.enableShutdownHooks();
  await app.listen(config.port);
}

void bootstrap();
