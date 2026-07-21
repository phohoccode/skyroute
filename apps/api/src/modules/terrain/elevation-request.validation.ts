import { z } from 'zod';

import type { ElevationProviderRequest } from './elevation-provider.contract';
import { ElevationProviderError } from './elevation-provider.error';

const pointSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  sampleKey: z.string().trim().min(1).max(256),
});

const requestSchema = z.object({
  points: z.array(pointSchema).min(1),
  requestContext: z
    .object({ correlationId: z.string().trim().min(1).max(128).optional() })
    .optional(),
  signal: z.instanceof(AbortSignal).optional(),
  verticalDatumExpectation: z.enum(['ELLIPSOID', 'MSL', 'PROVIDER_DEFINED', 'UNKNOWN']).optional(),
});

export function validateElevationProviderRequest(
  request: ElevationProviderRequest,
  maxBatchSize: number,
): ElevationProviderRequest {
  const parsed = requestSchema.safeParse(request);
  if (
    !parsed.success ||
    new Set((parsed.data?.points ?? []).map((point) => point.sampleKey)).size !==
      parsed.data?.points.length
  ) {
    throw new ElevationProviderError('ELEVATION_PROVIDER_REQUEST_INVALID', {
      provider: 'OPEN_METEO',
    });
  }
  if (parsed.data.points.length > maxBatchSize) {
    throw new ElevationProviderError('ELEVATION_BATCH_LIMIT_EXCEEDED', { provider: 'OPEN_METEO' });
  }
  return Object.freeze({
    ...parsed.data,
    points: Object.freeze(parsed.data.points.map((point) => Object.freeze({ ...point }))),
    requestContext:
      parsed.data.requestContext === undefined
        ? undefined
        : Object.freeze({ ...parsed.data.requestContext }),
  });
}
