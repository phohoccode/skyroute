import { NestFactory } from '@nestjs/core';

import { AppModule } from '@api/app.module';
import { configureApiApplication } from '@api/bootstrap';
import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const config = configureApiApplication(app);

  app.enableShutdownHooks();
  await app.listen(config.port);
  app
    .get(StructuredLoggerService)
    .log(
      'API started',
      { nodeEnvironment: config.nodeEnvironment, port: config.port },
      'Bootstrap',
    );
}

void bootstrap();
