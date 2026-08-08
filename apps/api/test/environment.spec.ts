import { describe, expect, it } from 'vitest';

import {
  getEnvironmentFilePaths,
  parseApplicationEnvironment,
  validateEnvironment,
} from '@api/config/environment';

const validEnvironment = {
  NODE_ENV: 'test',
  API_PORT: '3001',
  WEB_ORIGIN: 'http://localhost:3000',
  JWT_ACCESS_SECRET: 'test-jwt-access-secret-with-at-least-32-characters',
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
    expect(environment.JWT_ACCESS_TTL_SECONDS).toBe(900);
    expect(environment.REFRESH_TOKEN_TTL_SECONDS).toBe(2_592_000);
    expect(environment.WEB_ORIGIN).toEqual(['http://localhost:3000']);
    expect(environment.SECURITY_HSTS_ENABLED).toBe(false);
    expect(environment.TRUST_PROXY_HOPS).toBe(0);
    expect(environment.AUTH_RATE_LIMIT_LOGIN_LIMIT).toBe(10);
    expect(environment.AUTH_RATE_LIMIT_LOGIN_TTL_SECONDS).toBe(900);
    expect(environment.ANALYSIS_WORKER_CONCURRENCY).toBe(1);
    expect(environment.WEATHER_PROVIDER).toBe('OPEN_METEO');
    expect(environment.WEATHER_API_BASE_URL).toBe('https://api.open-meteo.com/v1/forecast');
    expect(environment.WEATHER_REQUEST_TIMEOUT_MS).toBe(5000);
    expect(environment.GEOCODING_PROVIDER).toBe('MAPTILER');
    expect(environment.GEOCODING_API_BASE_URL).toBe('https://api.maptiler.com/geocoding');
    expect(environment.GEOCODING_REQUEST_TIMEOUT_MS).toBe(5000);
    expect(environment.GEOCODING_COUNTRY_BIAS).toBe('vn');
    expect(environment.TERRAIN_MIN_CLEARANCE_METERS).toBe(30);
    expect(environment.TERRAIN_MIN_COVERAGE_RATIO).toBe(0.8);
    expect(environment.FLIGHT_LOG_SCAN_CONNECTION_TIMEOUT_MS).toBe(2000);
    expect(environment.FLIGHT_LOG_SCAN_HEALTH_CACHE_TTL_SECONDS).toBe(10);
    expect(environment.FLIGHT_LOG_SCAN_MAX_STREAM_BYTES).toBe(5_242_880);
  });

  it('rejects a scanner stream limit below the accepted upload size', () => {
    expect(() =>
      parseApplicationEnvironment({
        ...validEnvironment,
        FLIGHT_LOG_CSV_MAX_FILE_BYTES: '2048',
        FLIGHT_LOG_SCAN_MAX_STREAM_BYTES: '1024',
      }),
    ).toThrow('FLIGHT_LOG_SCAN_MAX_STREAM_BYTES');
  });

  it('rejects invalid ports', () => {
    expect(() => parseApplicationEnvironment({ ...validEnvironment, DB_PORT: '70000' })).toThrow(
      'DB_PORT',
    );
  });

  it('rejects invalid auth rate-limit configuration', () => {
    expect(() =>
      parseApplicationEnvironment({ ...validEnvironment, AUTH_RATE_LIMIT_LOGIN_LIMIT: '0' }),
    ).toThrow('AUTH_RATE_LIMIT_LOGIN_LIMIT');
    expect(() =>
      parseApplicationEnvironment({
        ...validEnvironment,
        AUTH_RATE_LIMIT_KEY_PREFIX: 'has spaces',
      }),
    ).toThrow('AUTH_RATE_LIMIT_KEY_PREFIX');
  });

  it('rejects inconsistent provider retry budgets and queue alert thresholds', () => {
    expect(() =>
      parseApplicationEnvironment({
        ...validEnvironment,
        PROVIDER_RETRY_BASE_DELAY_MS: '2000',
        PROVIDER_RETRY_MAX_DELAY_MS: '1000',
      }),
    ).toThrow('PROVIDER_RETRY_MAX_DELAY_MS');
    expect(() =>
      parseApplicationEnvironment({
        ...validEnvironment,
        PROVIDER_TOTAL_BUDGET_MS: '1000',
      }),
    ).toThrow('PROVIDER_TOTAL_BUDGET_MS');
    expect(() =>
      parseApplicationEnvironment({
        ...validEnvironment,
        OPERATIONS_QUEUE_BACKLOG_CRITICAL: '10',
        OPERATIONS_QUEUE_BACKLOG_WARNING: '10',
      }),
    ).toThrow('OPERATIONS_QUEUE_BACKLOG_CRITICAL');
  });

  it('normalizes an exact CORS allowlist and rejects malformed or credentialed origins', () => {
    expect(
      parseApplicationEnvironment({
        ...validEnvironment,
        WEB_ORIGIN: 'https://web.example.test, http://localhost:3000/',
      }).WEB_ORIGIN,
    ).toEqual(['https://web.example.test', 'http://localhost:3000']);
    expect(() =>
      parseApplicationEnvironment({
        ...validEnvironment,
        WEB_ORIGIN: 'https://web.example.test/path',
      }),
    ).toThrow('WEB_ORIGIN');
    expect(() =>
      parseApplicationEnvironment({
        ...validEnvironment,
        WEB_ORIGIN: 'https://user:pass@web.test',
      }),
    ).toThrow('WEB_ORIGIN');
  });

  it('serializes the normalized CORS allowlist for ConfigModule process assignment', () => {
    expect(
      validateEnvironment({
        ...validEnvironment,
        WEB_ORIGIN: 'http://localhost:3000, http://localhost:3001, http://localhost:3000',
      }).WEB_ORIGIN,
    ).toBe('http://localhost:3000,http://localhost:3001');
  });

  it('requires production secrets without weakening non-production validation', () => {
    expect(() =>
      parseApplicationEnvironment({ ...validEnvironment, NODE_ENV: 'production' }),
    ).toThrow('DB_PASSWORD');
  });

  it('requires a secure weather provider URL in production', () => {
    expect(() =>
      parseApplicationEnvironment({
        ...validEnvironment,
        NODE_ENV: 'production',
        WEATHER_API_BASE_URL: 'http://weather.example.test/v1/forecast',
      }),
    ).toThrow('WEATHER_API_BASE_URL');
  });

  it('rejects weather provider URLs that could contain credentials or an API key', () => {
    expect(() =>
      parseApplicationEnvironment({
        ...validEnvironment,
        WEATHER_API_BASE_URL: 'https://weather.example.test/v1/forecast?api_key=not-allowed',
      }),
    ).toThrow('WEATHER_API_BASE_URL');
  });

  it('rejects geocoding URLs containing credentials or query parameters', () => {
    expect(() =>
      parseApplicationEnvironment({
        ...validEnvironment,
        GEOCODING_API_BASE_URL: 'https://user:pass@geocoding.example.test/search',
      }),
    ).toThrow('GEOCODING_API_BASE_URL');
    expect(() =>
      parseApplicationEnvironment({
        ...validEnvironment,
        GEOCODING_API_BASE_URL: 'https://geocoding.example.test/search?key=not-allowed',
      }),
    ).toThrow('GEOCODING_API_BASE_URL');
  });

  it('rejects missing and weak JWT access secrets', () => {
    expect(() =>
      parseApplicationEnvironment({ ...validEnvironment, JWT_ACCESS_SECRET: '' }),
    ).toThrow('JWT_ACCESS_SECRET');
    expect(() =>
      parseApplicationEnvironment({ ...validEnvironment, JWT_ACCESS_SECRET: 'too-short' }),
    ).toThrow('JWT_ACCESS_SECRET');
  });

  it('selects test environment files before shared files', () => {
    const paths = getEnvironmentFilePaths({ NODE_ENV: 'test' });

    expect(paths[0]).toMatch(/apps[\\/]api[\\/]\.env\.test\.local$/);
    expect(paths[1]).toMatch(/apps[\\/]api[\\/]\.env\.local$/);
    expect(paths[2]).toMatch(/apps[\\/]api[\\/]\.env\.test$/);
    expect(paths[3]).toMatch(/apps[\\/]api[\\/]\.env$/);
  });
});
