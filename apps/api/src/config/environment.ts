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
const analysisWorkerConcurrencySchema = z.coerce.number().int().min(1).max(4).default(1);
const restrictedZoneWarningDistanceSchema = z.coerce
  .number()
  .finite()
  .min(0)
  .max(100_000)
  .default(100);

const booleanSchema = z.enum(['true', 'false']).transform((value) => value === 'true');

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
    WEB_ORIGIN: z.string().trim().url().optional(),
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
    ANALYSIS_WORKER_ENABLED: booleanSchema.optional(),
    ANALYSIS_WORKER_CONCURRENCY: analysisWorkerConcurrencySchema,
    RESTRICTED_ZONE_WARNING_DISTANCE_METERS: restrictedZoneWarningDistanceSchema,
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
  })
  .superRefine((environment, context) => {
    if (environment.NODE_ENV !== 'production') {
      return;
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

const workspaceRoot = resolve(__dirname, '../../../..');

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
  return {
    ...environment,
    ...parseApplicationEnvironment(environment),
  };
}

export function getEnvironmentFilePaths(environment: EnvironmentSource = process.env): string[] {
  const nodeEnvironment = nodeEnvironmentSchema.safeParse(environment.NODE_ENV);
  const name = nodeEnvironment.success ? nodeEnvironment.data : 'development';

  return [
    resolve(workspaceRoot, `.env.${name}.local`),
    resolve(workspaceRoot, '.env.local'),
    resolve(workspaceRoot, `.env.${name}`),
    resolve(workspaceRoot, '.env'),
  ];
}

export const environmentFilePaths = getEnvironmentFilePaths();
