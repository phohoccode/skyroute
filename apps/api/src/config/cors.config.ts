import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';

export function createCorsOptions(origin: string | undefined): CorsOptions | undefined {
  if (origin === undefined) {
    return undefined;
  }

  return {
    origin,
    credentials: false,
    exposedHeaders: ['Retry-After', 'X-Correlation-ID'],
  };
}
