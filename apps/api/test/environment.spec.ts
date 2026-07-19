import { describe, expect, it } from 'vitest';

import { getEnvironmentFilePaths, parseApplicationEnvironment } from '@api/config/environment';

const validEnvironment = {
  NODE_ENV: 'test',
  API_PORT: '3001',
  DB_HOST: 'localhost',
  DB_PORT: '3306',
  DB_USERNAME: 'root',
  DB_PASSWORD: '',
  DB_DATABASE: 'skyroute_test',
  DB_LOGGING: 'false',
  REDIS_HOST: 'localhost',
  REDIS_PORT: '6379',
  OBJECT_STORAGE_ENDPOINT: 'http://localhost:9000',
  OBJECT_STORAGE_REGION: 'us-east-1',
  OBJECT_STORAGE_ACCESS_KEY: '',
  OBJECT_STORAGE_SECRET_KEY: '',
  OBJECT_STORAGE_BUCKET: 'skyroute-test',
  OBJECT_STORAGE_FORCE_PATH_STYLE: 'true',
} as const;

describe('environment validation', () => {
  it('coerces typed values and applies the health timeout default', () => {
    const environment = parseApplicationEnvironment(validEnvironment);

    expect(environment.API_PORT).toBe(3001);
    expect(environment.DB_PORT).toBe(3306);
    expect(environment.DB_LOGGING).toBe(false);
    expect(environment.HEALTH_CHECK_TIMEOUT_MS).toBe(2000);
  });

  it('rejects invalid ports', () => {
    expect(() => parseApplicationEnvironment({ ...validEnvironment, DB_PORT: '70000' })).toThrow(
      'DB_PORT',
    );
  });

  it('requires production secrets without weakening non-production validation', () => {
    expect(() =>
      parseApplicationEnvironment({ ...validEnvironment, NODE_ENV: 'production' }),
    ).toThrow('DB_PASSWORD');
  });

  it('selects test environment files before shared files', () => {
    const paths = getEnvironmentFilePaths({ NODE_ENV: 'test' });

    expect(paths[0]).toMatch(/\.env\.test\.local$/);
    expect(paths[1]).toMatch(/\.env\.local$/);
    expect(paths[2]).toMatch(/\.env\.test$/);
    expect(paths[3]).toMatch(/\.env$/);
  });
});
