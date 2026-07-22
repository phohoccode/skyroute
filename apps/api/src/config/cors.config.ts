import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';

export function isCorsOriginAllowed(
  requestOrigin: string | undefined,
  allowedOrigins: ReadonlySet<string>,
): boolean {
  return requestOrigin === undefined || allowedOrigins.has(requestOrigin);
}

export function createCorsOptions(origins: readonly string[]): CorsOptions | undefined {
  if (origins.length === 0) return undefined;
  const allowedOrigins = new Set(origins);

  return {
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Correlation-ID'],
    credentials: false,
    maxAge: 600,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    optionsSuccessStatus: 204,
    origin(requestOrigin, callback) {
      callback(null, isCorsOriginAllowed(requestOrigin, allowedOrigins));
    },
    exposedHeaders: ['Retry-After', 'X-Correlation-ID'],
  };
}
