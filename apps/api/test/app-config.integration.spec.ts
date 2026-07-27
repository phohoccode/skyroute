import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Module, type INestApplicationContext } from '@nestjs/common';
import { ConfigModule, type ConfigType } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { describe, expect, it } from 'vitest';

import { appConfig } from '@api/config/app.config';
import { validateEnvironment } from '@api/config/environment';

const baseEnvironment = [
  'NODE_ENV=test',
  'API_PORT=3001',
  'JWT_ACCESS_SECRET=test-jwt-access-secret-with-at-least-32-characters',
  'DB_HOST=localhost',
  'DB_PORT=3306',
  'DB_USERNAME=root',
  'DB_PASSWORD=',
  'DB_DATABASE=skyroute_test',
  'DB_LOGGING=false',
  'REDIS_HOST=localhost',
  'REDIS_PORT=6379',
  'OBJECT_STORAGE_ENDPOINT=http://localhost:9000',
  'OBJECT_STORAGE_REGION=us-east-1',
  'OBJECT_STORAGE_ACCESS_KEY=',
  'OBJECT_STORAGE_SECRET_KEY=',
  'OBJECT_STORAGE_BUCKET=skyroute-test',
  'OBJECT_STORAGE_FORCE_PATH_STYLE=true',
];

async function loadAppConfigFromEnvFile(
  webOrigin: string | undefined,
): Promise<ConfigType<typeof appConfig>> {
  const directory = await mkdtemp(join(tmpdir(), 'skyroute-app-config-'));
  const environmentFile = join(directory, '.env');
  const previousEnvironment = process.env;
  let context: INestApplicationContext | undefined;

  await writeFile(
    environmentFile,
    `${[...baseEnvironment, ...(webOrigin === undefined ? [] : [`WEB_ORIGIN=${webOrigin}`])].join('\n')}\n`,
    'utf8',
  );
  process.env = {};

  try {
    const configuredModule = await ConfigModule.forRoot({
      envFilePath: environmentFile,
      load: [appConfig],
      validate: validateEnvironment,
      validatePredefined: false,
    });

    @Module({ imports: [configuredModule] })
    class AppConfigTestModule {}

    context = await NestFactory.createApplicationContext(AppConfigTestModule, { logger: false });

    return context.get<ConfigType<typeof appConfig>>(appConfig.KEY);
  } finally {
    await context?.close();
    process.env = previousEnvironment;
    await rm(directory, { force: true, recursive: true });
  }
}

describe('app config integration', () => {
  it.each([
    ['one origin', 'http://localhost:3000', ['http://localhost:3000']],
    [
      'multiple origins',
      'http://localhost:3000,http://localhost:3001',
      ['http://localhost:3000', 'http://localhost:3001'],
    ],
    [
      'whitespace and empty entries',
      ' http://localhost:3000, , http://localhost:3001 ',
      ['http://localhost:3000', 'http://localhost:3001'],
    ],
    ['an empty value', '', []],
    [
      'duplicate origins',
      'http://localhost:3000,http://localhost:3001,http://localhost:3000',
      ['http://localhost:3000', 'http://localhost:3001'],
    ],
    ['an undefined value', undefined, []],
  ])('loads %s through ConfigModule and appConfig', async (_name, value, expected) => {
    await expect(loadAppConfigFromEnvFile(value)).resolves.toMatchObject({
      webOrigins: expected,
    });
  });
});
