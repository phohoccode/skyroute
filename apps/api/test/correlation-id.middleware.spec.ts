import { describe, expect, it } from 'vitest';

import { CorrelationContextService } from '@api/common/context/correlation-context.service';
import {
  CORRELATION_ID_HEADER,
  CorrelationIdMiddleware,
} from '@api/common/http/correlation-id.middleware';
import type { HttpRequest, HttpResponse } from '@api/common/http/http.types';
import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';

function createResponse(): Readonly<{
  headers: Map<string, string>;
  response: HttpResponse;
}> {
  const headers = new Map<string, string>();
  const response: HttpResponse = {
    statusCode: 200,
    json: () => undefined,
    once: () => undefined,
    setHeader: (name, value) => {
      headers.set(name, value);
    },
    status: (statusCode) => {
      response.statusCode = statusCode;
      return response;
    },
  };

  return { headers, response };
}

function createMiddleware(): Readonly<{
  context: CorrelationContextService;
  middleware: CorrelationIdMiddleware;
}> {
  const context = new CorrelationContextService();
  const logger = new StructuredLoggerService(context);

  return {
    context,
    middleware: new CorrelationIdMiddleware(context, logger),
  };
}

describe('CorrelationIdMiddleware', () => {
  it('retains a valid client correlation ID throughout the request context', () => {
    const { context, middleware } = createMiddleware();
    const { headers, response } = createResponse();
    const request: HttpRequest = {
      headers: { [CORRELATION_ID_HEADER]: 'client-request_123' },
      method: 'GET',
      url: '/health',
    };
    let observedCorrelationId: string | undefined;

    middleware.use(request, response, () => {
      observedCorrelationId = context.getCorrelationId();
    });

    expect(observedCorrelationId).toBe('client-request_123');
    expect(headers.get(CORRELATION_ID_HEADER)).toBe('client-request_123');
  });

  it('replaces a missing or invalid client value with a UUID', () => {
    const { middleware } = createMiddleware();
    const { headers, response } = createResponse();
    const request: HttpRequest = {
      headers: { [CORRELATION_ID_HEADER]: 'invalid value with spaces' },
      method: 'GET',
      url: '/health',
    };

    middleware.use(request, response, () => undefined);

    expect(headers.get(CORRELATION_ID_HEADER)).toMatch(/^[0-9a-f-]{36}$/i);
  });
});
