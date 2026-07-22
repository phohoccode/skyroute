import { NestFactory } from '@nestjs/core';

import { AppModule } from '@api/app.module';
import { configureApiApplication } from '@api/bootstrap';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const config = configureApiApplication(app);
  app.enableShutdownHooks();
  await app.listen(config.port);
}

void bootstrap();
