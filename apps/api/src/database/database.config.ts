import { registerAs } from '@nestjs/config';
import { join } from 'node:path';
import type { MysqlDataSourceOptions } from 'typeorm/driver/mysql/MysqlDataSourceOptions';

import { parseDatabaseEnvironment } from '../config/environment';

export function createDatabaseOptions(
  environment: Readonly<Record<string, unknown>>,
): MysqlDataSourceOptions {
  const database = parseDatabaseEnvironment(environment);

  return {
    type: 'mysql',
    host: database.DB_HOST,
    port: database.DB_PORT,
    username: database.DB_USERNAME,
    password: database.DB_PASSWORD,
    database: database.DB_DATABASE,
    charset: 'utf8mb4_0900_ai_ci',
    timezone: 'Z',
    supportBigNumbers: true,
    bigNumberStrings: true,
    synchronize: false,
    dropSchema: false,
    migrationsRun: false,
    logging: database.DB_LOGGING ? ['error', 'warn', 'schema', 'migration'] : false,
    entities: [join(__dirname, '..', '**', '*.entity{.ts,.js}')],
    migrations: [join(__dirname, 'migrations', '*{.ts,.js}')],
    migrationsTableName: 'typeorm_migrations',
    migrationsTransactionMode: 'each',
  };
}

export const databaseConfig = registerAs('database', () => createDatabaseOptions(process.env));
