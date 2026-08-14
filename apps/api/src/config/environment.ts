import { resolve } from 'node:path';
import { z } from 'zod';

type EnvironmentSource = Readonly<Record<string, unknown>>;

const nodeEnvironmentSchema = z.enum(['development', 'test', 'production']);

const portSchema = z.coerce
  .number()
  .int()
  .min(1, 'must be between 1 and 65535')
  .max(65_535, 'must be between 1 and 65535');

const timeoutSchema = z.coerce
  .number()
  .int()
  .min(100, 'must be between 100 and 30000 milliseconds')
  .max(30_000, 'must be between 100 and 30000 milliseconds')
  .default(2_000);

const passwordHashRoundsSchema = z.coerce
  .number()
  .int()
  .min(10, 'must be between 10 and 15')
  .max(15, 'must be between 10 and 15')
  .default(12);

const jwtAccessSecretSchema = z.string().trim().min(32, 'must be at least 32 characters long');

const jwtAccessTtlSchema = z.coerce
  .number()
  .int()
  .min(60, 'must be between 60 and 3600 seconds')
  .max(3_600, 'must be between 60 and 3600 seconds')
  .default(900);

const refreshTokenTtlSchema = z.coerce
  .number()
  .int()
  .min(3_600, 'must be between 3600 and 7776000 seconds')
  .max(7_776_000, 'must be between 3600 and 7776000 seconds')
  .default(2_592_000);

const rateLimitValueSchema = z.coerce.number().int().min(1).max(10_000);
const rateLimitTtlSchema = z.coerce.number().int().min(1).max(86_400);
const trustProxyHopsSchema = z.coerce.number().int().min(0).max(5).default(0);
const analysisWorkerConcurrencySchema = z.coerce.number().int().min(1).max(4).default(1);
const analysisQueuePrefixSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[A-Za-z0-9:_-]+$/)
  .default('bull');
const restrictedZoneWarningDistanceSchema = z.coerce
  .number()
  .finite()
  .min(0)
  .max(100_000)
  .default(100);
const weatherRequestTimeoutSchema = z.coerce
  .number()
  .int()
  .min(100, 'must be between 100 and 30000 milliseconds')
  .max(30_000, 'must be between 100 and 30000 milliseconds')
  .default(5_000);
const geocodingRequestTimeoutSchema = z.coerce
  .number()
  .int()
  .min(100, 'must be between 100 and 30000 milliseconds')
  .max(30_000, 'must be between 100 and 30000 milliseconds')
  .default(5_000);
const geocodingCountryBiasSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z]{2}$/, 'must be a two-letter ISO country code')
  .default('vn');
const weatherSampleLimitSchema = z.coerce.number().int().min(1).max(12).default(6);
const weatherFetchConcurrencySchema = z.coerce.number().int().min(1).max(4).default(2);
const weatherCacheTtlSchema = z.coerce.number().int().min(60).max(86_400).default(900);
const weatherStaleAgeSchema = z.coerce.number().int().min(60).max(604_800).default(3_600);
const weatherCoverageRatioSchema = z.coerce.number().finite().min(0).max(1).default(0.5);
const weatherWindWarningRatioSchema = z.coerce.number().finite().min(0.5).max(1).default(0.8);
const weatherPrecipitationSchema = z.coerce.number().finite().min(0).max(500).default(0.1);
const weatherProbabilitySchema = z.coerce.number().finite().min(0).max(100).default(60);
const weatherVisibilitySchema = z.coerce.number().finite().min(100).max(20_000).default(1_000);
const weatherApiBaseUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((value) => ['http:', 'https:'].includes(new URL(value).protocol), {
    message: 'must use the http or https protocol',
  })
  .refine((value) => {
    const url = new URL(value);

    return url.username.length === 0 && url.password.length === 0 && url.search.length === 0;
  }, 'must not contain credentials or query parameters');
const elevationSampleIntervalSchema = z.coerce
  .number()
  .finite()
  .min(25, 'must be between 25 and 10000 meters')
  .max(10_000, 'must be between 25 and 10000 meters')
  .default(250);
const terrainSampleLimitSchema = z.coerce.number().int().min(2).max(2_000).default(500);
const terrainClearanceSchema = z.coerce.number().finite().min(0).max(5_000).default(30);
const terrainElevationChangeSchema = z.coerce.number().finite().min(1).max(10_000).default(50);
const terrainCoverageRatioSchema = z.coerce.number().finite().min(0).max(1).default(0.8);
const terrainResolutionSchema = z.coerce.number().finite().min(1).max(10_000).default(100);
const elevationRequestTimeoutSchema = z.coerce
  .number()
  .int()
  .min(100, 'must be between 100 and 30000 milliseconds')
  .max(30_000, 'must be between 100 and 30000 milliseconds')
  .default(5_000);
const elevationApiBaseUrlSchema = weatherApiBaseUrlSchema.default(
  'https://api.open-meteo.com/v1/elevation',
);
const flightLogCsvFileSizeSchema = z.coerce
  .number()
  .int()
  .min(1_024, 'must be between 1024 and 5242880 bytes')
  .max(5_242_880, 'must be between 1024 and 5242880 bytes')
  .default(1_048_576);
const flightLogProcessingConcurrencySchema = z.coerce.number().int().min(1).max(4).default(1);
const flightLogScanDurationSchema = z.coerce.number().int().min(100).max(120_000);
const flightLogScanConnectionTimeoutSchema = z.coerce.number().int().min(100).max(30_000);
const flightLogScanHealthCacheSchema = z.coerce.number().int().min(1).max(300);
const flightLogScanRetentionSchema = z.coerce.number().int().min(3_600).max(7_776_000);
const providerAttemptSchema = z.coerce.number().int().min(1).max(5).default(3);
const providerBackoffSchema = z.coerce.number().int().min(10).max(10_000);
const providerBudgetSchema = z.coerce.number().int().min(100).max(120_000);
const jobAttemptSchema = z.coerce.number().int().min(1).max(10).default(3);
const jobTimeoutSchema = z.coerce.number().int().min(1_000).max(900_000);

const booleanSchema = z.enum(['true', 'false']).transform((value) => value === 'true');

const corsOriginSchema = z
  .string()
  .trim()
  .url()
  .refine((value) => ['http:', 'https:'].includes(new URL(value).protocol), {
    message: 'must use the http or https protocol',
  })
  .refine((value) => {
    const url = new URL(value);
    return (
      url.username.length === 0 &&
      url.password.length === 0 &&
      url.pathname === '/' &&
      url.search.length === 0 &&
      url.hash.length === 0
    );
  }, 'must be an origin without credentials, path, query, or fragment')
  .transform((value) => new URL(value).origin);

const webOriginsSchema = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0),
  )
  .pipe(z.array(corsOriginSchema).max(20))
  .transform((origins) => [...new Set(origins)])
  .optional();

const databaseEnvironmentSchema = z.object({
  DB_HOST: z.string().trim().min(1),
  DB_PORT: portSchema,
  DB_USERNAME: z.string().trim().min(1),
  DB_PASSWORD: z.string(),
  DB_DATABASE: z.string().trim().min(1),
  DB_LOGGING: booleanSchema,
});

const applicationEnvironmentSchema = z
  .object({
    NODE_ENV: nodeEnvironmentSchema.default('development'),
    API_PORT: portSchema,
    WEB_ORIGIN: webOriginsSchema,
    TRUST_PROXY_HOPS: trustProxyHopsSchema,
    SECURITY_HSTS_ENABLED: booleanSchema.default(false),
    HEALTH_CHECK_TIMEOUT_MS: timeoutSchema,
    PASSWORD_HASH_ROUNDS: passwordHashRoundsSchema,
    JWT_ACCESS_SECRET: jwtAccessSecretSchema,
    JWT_ACCESS_TTL_SECONDS: jwtAccessTtlSchema,
    REFRESH_TOKEN_TTL_SECONDS: refreshTokenTtlSchema,
    AUTH_RATE_LIMIT_KEY_PREFIX: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[A-Za-z0-9:_-]+$/)
      .default('skyroute:auth-rate-limit'),
    AUTH_RATE_LIMIT_REGISTER_LIMIT: rateLimitValueSchema.default(5),
    AUTH_RATE_LIMIT_REGISTER_TTL_SECONDS: rateLimitTtlSchema.default(3_600),
    AUTH_RATE_LIMIT_LOGIN_LIMIT: rateLimitValueSchema.default(10),
    AUTH_RATE_LIMIT_LOGIN_TTL_SECONDS: rateLimitTtlSchema.default(900),
    AUTH_RATE_LIMIT_REFRESH_LIMIT: rateLimitValueSchema.default(30),
    AUTH_RATE_LIMIT_REFRESH_TTL_SECONDS: rateLimitTtlSchema.default(900),
    AUTH_RATE_LIMIT_CHANGE_PASSWORD_LIMIT: rateLimitValueSchema.default(5),
    AUTH_RATE_LIMIT_CHANGE_PASSWORD_TTL_SECONDS: rateLimitTtlSchema.default(900),
    SECURITY_RATE_LIMIT_KEY_PREFIX: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[A-Za-z0-9:_-]+$/)
      .default('skyroute:security-rate-limit'),
    ANALYSIS_RATE_LIMIT_CREATE_LIMIT: rateLimitValueSchema.default(10),
    ANALYSIS_RATE_LIMIT_CREATE_TTL_SECONDS: rateLimitTtlSchema.default(60),
    ANALYSIS_RATE_LIMIT_RETRY_LIMIT: rateLimitValueSchema.default(5),
    ANALYSIS_RATE_LIMIT_RETRY_TTL_SECONDS: rateLimitTtlSchema.default(3_600),
    ANALYSIS_RATE_LIMIT_AUXILIARY_LIMIT: rateLimitValueSchema.default(30),
    ANALYSIS_RATE_LIMIT_AUXILIARY_TTL_SECONDS: rateLimitTtlSchema.default(60),
    UPLOAD_RATE_LIMIT_CSV_LIMIT: rateLimitValueSchema.default(10),
    UPLOAD_RATE_LIMIT_CSV_TTL_SECONDS: rateLimitTtlSchema.default(3_600),
    UPLOAD_RATE_LIMIT_RESTRICTED_ZONE_LIMIT: rateLimitValueSchema.default(10),
    UPLOAD_RATE_LIMIT_RESTRICTED_ZONE_TTL_SECONDS: rateLimitTtlSchema.default(3_600),
    GEOCODING_RATE_LIMIT_SEARCH_LIMIT: rateLimitValueSchema.default(30),
    GEOCODING_RATE_LIMIT_SEARCH_TTL_SECONDS: rateLimitTtlSchema.default(60),
    TEMPLATE_REPORT_RATE_LIMIT_LIMIT: rateLimitValueSchema.default(10),
    TEMPLATE_REPORT_RATE_LIMIT_TTL_SECONDS: rateLimitTtlSchema.default(3_600),
    ANALYSIS_WORKER_ENABLED: booleanSchema.optional(),
    ANALYSIS_WORKER_CONCURRENCY: analysisWorkerConcurrencySchema,
    ANALYSIS_QUEUE_PREFIX: analysisQueuePrefixSchema,
    RESTRICTED_ZONE_WARNING_DISTANCE_METERS: restrictedZoneWarningDistanceSchema,
    WEATHER_PROVIDER: z.literal('OPEN_METEO').default('OPEN_METEO'),
    WEATHER_API_BASE_URL: weatherApiBaseUrlSchema.default('https://api.open-meteo.com/v1/forecast'),
    WEATHER_REQUEST_TIMEOUT_MS: weatherRequestTimeoutSchema,
    PROVIDER_MAX_ATTEMPTS: providerAttemptSchema,
    PROVIDER_RETRY_BASE_DELAY_MS: providerBackoffSchema.default(250),
    PROVIDER_RETRY_MAX_DELAY_MS: providerBackoffSchema.default(2_000),
    PROVIDER_TOTAL_BUDGET_MS: providerBudgetSchema.default(15_000),
    WEATHER_MAX_SAMPLE_POINTS: weatherSampleLimitSchema,
    WEATHER_FETCH_CONCURRENCY: weatherFetchConcurrencySchema,
    WEATHER_CACHE_TTL_SECONDS: weatherCacheTtlSchema,
    WEATHER_MAX_STALE_AGE_SECONDS: weatherStaleAgeSchema,
    WEATHER_MIN_SAMPLE_COVERAGE_RATIO: weatherCoverageRatioSchema,
    WEATHER_WIND_WARNING_RATIO: weatherWindWarningRatioSchema,
    WEATHER_PRECIPITATION_WARNING_MM: weatherPrecipitationSchema,
    WEATHER_PRECIPITATION_WARNING_PROBABILITY_PERCENT: weatherProbabilitySchema,
    WEATHER_LOW_VISIBILITY_WARNING_METERS: weatherVisibilitySchema,
    GEOCODING_PROVIDER: z.literal('MAPTILER').default('MAPTILER'),
    GEOCODING_API_BASE_URL: weatherApiBaseUrlSchema.default('https://api.maptiler.com/geocoding'),
    GEOCODING_API_KEY: z.string().trim().default(''),
    GEOCODING_REQUEST_TIMEOUT_MS: geocodingRequestTimeoutSchema,
    GEOCODING_COUNTRY_BIAS: geocodingCountryBiasSchema,
    ELEVATION_PROVIDER: z.literal('OPEN_METEO').default('OPEN_METEO'),
    ELEVATION_API_BASE_URL: elevationApiBaseUrlSchema,
    ELEVATION_REQUEST_TIMEOUT_MS: elevationRequestTimeoutSchema,
    TERRAIN_SAMPLE_INTERVAL_METERS: elevationSampleIntervalSchema,
    TERRAIN_MAX_SAMPLE_POINTS: terrainSampleLimitSchema,
    TERRAIN_MIN_CLEARANCE_METERS: terrainClearanceSchema,
    TERRAIN_ELEVATION_CHANGE_WARNING_METERS: terrainElevationChangeSchema,
    TERRAIN_MIN_COVERAGE_RATIO: terrainCoverageRatioSchema,
    TERRAIN_MAX_HORIZONTAL_RESOLUTION_METERS: terrainResolutionSchema,
    FLIGHT_LOG_CSV_MAX_FILE_BYTES: flightLogCsvFileSizeSchema,
    ANALYSIS_JOB_MAX_ATTEMPTS: jobAttemptSchema,
    ANALYSIS_JOB_BACKOFF_MS: providerBackoffSchema.default(1_000),
    ANALYSIS_JOB_TIMEOUT_MS: jobTimeoutSchema.default(300_000),
    FLIGHT_LOG_PROCESSING_MAX_ATTEMPTS: jobAttemptSchema,
    FLIGHT_LOG_PROCESSING_BACKOFF_MS: providerBackoffSchema.default(1_000),
    FLIGHT_LOG_PROCESSING_TIMEOUT_MS: jobTimeoutSchema.default(120_000),
    JOB_RETENTION_COMPLETED_COUNT: z.coerce.number().int().min(10).max(10_000).default(1_000),
    JOB_RETENTION_FAILED_COUNT: z.coerce.number().int().min(10).max(10_000).default(1_000),
    OPERATIONS_QUEUE_BACKLOG_WARNING: z.coerce.number().int().min(1).max(100_000).default(100),
    OPERATIONS_QUEUE_BACKLOG_CRITICAL: z.coerce.number().int().min(1).max(100_000).default(500),
    FLIGHT_LOG_PROCESSING_WORKER_ENABLED: booleanSchema.optional(),
    FLIGHT_LOG_PROCESSING_WORKER_CONCURRENCY: flightLogProcessingConcurrencySchema,
    FLIGHT_LOG_MALWARE_SCANNER_MODE: z.enum(['CLAMAV', 'DETERMINISTIC_TEST']).optional(),
    FLIGHT_LOG_SCAN_HOST: z.string().trim().min(1).max(255).default('127.0.0.1'),
    FLIGHT_LOG_SCAN_PORT: portSchema.default(3310),
    FLIGHT_LOG_SCAN_CONNECTION_TIMEOUT_MS: flightLogScanConnectionTimeoutSchema.default(2_000),
    FLIGHT_LOG_SCAN_TIMEOUT_MS: flightLogScanDurationSchema.default(10_000),
    FLIGHT_LOG_SCAN_HEALTH_TIMEOUT_MS: flightLogScanConnectionTimeoutSchema.default(2_000),
    FLIGHT_LOG_SCAN_HEALTH_CACHE_TTL_SECONDS: flightLogScanHealthCacheSchema.default(10),
    FLIGHT_LOG_SCAN_MAX_STREAM_BYTES: flightLogCsvFileSizeSchema.default(5_242_880),
    FLIGHT_LOG_SCAN_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
    FLIGHT_LOG_SCAN_BACKOFF_MS: flightLogScanDurationSchema.default(2_000),
    FLIGHT_LOG_SCAN_WORKER_ENABLED: booleanSchema.optional(),
    FLIGHT_LOG_SCAN_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(4).default(1),
    FLIGHT_LOG_SCAN_INFECTED_RETENTION_SECONDS: flightLogScanRetentionSchema.default(604_800),
    FLIGHT_LOG_SCAN_FAILED_RETENTION_SECONDS: flightLogScanRetentionSchema.default(259_200),
    FLIGHT_LOG_SCAN_CLEANUP_INTERVAL_SECONDS: z.coerce
      .number()
      .int()
      .min(60)
      .max(86_400)
      .default(3_600),
    FLIGHT_LOG_SCAN_CLEANUP_BATCH_SIZE: z.coerce.number().int().min(1).max(500).default(100),
    ...databaseEnvironmentSchema.shape,
    REDIS_HOST: z.string().trim().min(1),
    REDIS_PORT: portSchema,
    OBJECT_STORAGE_ENDPOINT: z
      .string()
      .trim()
      .url()
      .refine((value) => ['http:', 'https:'].includes(new URL(value).protocol), {
        message: 'must use the http or https protocol',
      }),
    OBJECT_STORAGE_REGION: z.string().trim().min(1),
    OBJECT_STORAGE_ACCESS_KEY: z.string(),
    OBJECT_STORAGE_SECRET_KEY: z.string(),
    OBJECT_STORAGE_BUCKET: z.string().trim().min(1),
    OBJECT_STORAGE_FORCE_PATH_STYLE: booleanSchema,
    TEMPLATE_MEDIA_MAX_FILE_BYTES: z.coerce
      .number()
      .int()
      .min(1_024)
      .max(16_777_216)
      .default(8_388_608),
    TEMPLATE_MEDIA_MAX_IMAGES: z.coerce.number().int().min(1).max(20).default(8),
    TEMPLATE_MEDIA_MAX_DIMENSION_PIXELS: z.coerce
      .number()
      .int()
      .min(1_024)
      .max(20_000)
      .default(12_000),
    TEMPLATE_MEDIA_MAX_DECODED_PIXELS: z.coerce
      .number()
      .int()
      .min(1_048_576)
      .max(100_000_000)
      .default(40_000_000),
    TEMPLATE_MEDIA_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
  })
  .superRefine((environment, context) => {
    if (environment.PROVIDER_RETRY_MAX_DELAY_MS < environment.PROVIDER_RETRY_BASE_DELAY_MS) {
      context.addIssue({
        code: 'custom',
        message: 'must be greater than or equal to PROVIDER_RETRY_BASE_DELAY_MS',
        path: ['PROVIDER_RETRY_MAX_DELAY_MS'],
      });
    }
    if (
      environment.PROVIDER_TOTAL_BUDGET_MS <
      Math.max(environment.WEATHER_REQUEST_TIMEOUT_MS, environment.ELEVATION_REQUEST_TIMEOUT_MS)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'must cover at least one configured provider attempt',
        path: ['PROVIDER_TOTAL_BUDGET_MS'],
      });
    }
    if (
      environment.OPERATIONS_QUEUE_BACKLOG_CRITICAL <= environment.OPERATIONS_QUEUE_BACKLOG_WARNING
    ) {
      context.addIssue({
        code: 'custom',
        message: 'must be greater than OPERATIONS_QUEUE_BACKLOG_WARNING',
        path: ['OPERATIONS_QUEUE_BACKLOG_CRITICAL'],
      });
    }
    if (environment.FLIGHT_LOG_SCAN_MAX_STREAM_BYTES < environment.FLIGHT_LOG_CSV_MAX_FILE_BYTES) {
      context.addIssue({
        code: 'custom',
        message: 'must be greater than or equal to FLIGHT_LOG_CSV_MAX_FILE_BYTES',
        path: ['FLIGHT_LOG_SCAN_MAX_STREAM_BYTES'],
      });
    }

    if (environment.NODE_ENV !== 'production') {
      return;
    }

    if (environment.FLIGHT_LOG_MALWARE_SCANNER_MODE !== 'CLAMAV') {
      context.addIssue({
        code: 'custom',
        message: 'must be CLAMAV when NODE_ENV=production',
        path: ['FLIGHT_LOG_MALWARE_SCANNER_MODE'],
      });
    }

    if (new URL(environment.WEATHER_API_BASE_URL).protocol !== 'https:') {
      context.addIssue({
        code: 'custom',
        message: 'must use HTTPS when NODE_ENV=production',
        path: ['WEATHER_API_BASE_URL'],
      });
    }
    if (new URL(environment.ELEVATION_API_BASE_URL).protocol !== 'https:') {
      context.addIssue({
        code: 'custom',
        message: 'must use HTTPS when NODE_ENV=production',
        path: ['ELEVATION_API_BASE_URL'],
      });
    }
    if (new URL(environment.GEOCODING_API_BASE_URL).protocol !== 'https:') {
      context.addIssue({
        code: 'custom',
        message: 'must use HTTPS when NODE_ENV=production',
        path: ['GEOCODING_API_BASE_URL'],
      });
    }

    const requiredSecrets = [
      ['DB_PASSWORD', environment.DB_PASSWORD],
      ['OBJECT_STORAGE_ACCESS_KEY', environment.OBJECT_STORAGE_ACCESS_KEY],
      ['OBJECT_STORAGE_SECRET_KEY', environment.OBJECT_STORAGE_SECRET_KEY],
    ] as const;

    for (const [key, value] of requiredSecrets) {
      if (value.trim().length === 0) {
        context.addIssue({
          code: 'custom',
          message: 'must be set when NODE_ENV=production',
          path: [key],
        });
      }
    }
  });

export type ApplicationEnvironment = z.infer<typeof applicationEnvironmentSchema>;
export type DatabaseEnvironment = z.infer<typeof databaseEnvironmentSchema>;

const apiRoot = resolve(__dirname, '../..');

function formatValidationError(error: z.ZodError): Error {
  const details = error.issues
    .map((issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`)
    .join('; ');

  return new Error(`Invalid environment configuration: ${details}`);
}

function parseWithSchema<T>(schema: z.ZodType<T>, environment: EnvironmentSource): T {
  const result = schema.safeParse(environment);

  if (!result.success) {
    throw formatValidationError(result.error);
  }

  return result.data;
}

export function parseApplicationEnvironment(
  environment: EnvironmentSource,
): ApplicationEnvironment {
  return parseWithSchema(applicationEnvironmentSchema, environment);
}

export function parseDatabaseEnvironment(environment: EnvironmentSource): DatabaseEnvironment {
  return parseWithSchema(databaseEnvironmentSchema, environment);
}

export function validateEnvironment(environment: EnvironmentSource): Record<string, unknown> {
  const validatedEnvironment = parseApplicationEnvironment(environment);

  return {
    ...environment,
    ...validatedEnvironment,
    ...(validatedEnvironment.WEB_ORIGIN === undefined
      ? {}
      : { WEB_ORIGIN: validatedEnvironment.WEB_ORIGIN.join(',') }),
  };
}

export function getEnvironmentFilePaths(environment: EnvironmentSource = process.env): string[] {
  const nodeEnvironment = nodeEnvironmentSchema.safeParse(environment.NODE_ENV);
  const name = nodeEnvironment.success ? nodeEnvironment.data : 'development';

  return [
    resolve(apiRoot, `.env.${name}.local`),
    resolve(apiRoot, '.env.local'),
    resolve(apiRoot, `.env.${name}`),
    resolve(apiRoot, '.env'),
  ];
}

export const environmentFilePaths = getEnvironmentFilePaths();
