import 'reflect-metadata';

import { config as loadEnvironmentFile } from 'dotenv';
import { DataSource } from 'typeorm';

import { environmentFilePaths } from '../config/environment';
import { createDatabaseOptions } from './database.config';

for (const path of environmentFilePaths) {
  loadEnvironmentFile({ path, override: false, quiet: true });
}

const dataSource = new DataSource(createDatabaseOptions(process.env));

export default dataSource;
