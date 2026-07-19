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
    HEALTH_CHECK_TIMEOUT_MS: timeoutSchema,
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
