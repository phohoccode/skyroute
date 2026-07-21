import { Injectable, type NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';

import { CorrelationContextService } from '../context/correlation-context.service';
import { StructuredLoggerService } from '../logging/structured-logger.service';
import { getRequestPath, type HttpRequest, type HttpResponse } from './http.types';

export const CORRELATION_ID_HEADER = 'x-correlation-id';

const correlationIdPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function resolveCorrelationId(header: string | string[] | undefined): string {
  if (typeof header === 'string' && correlationIdPattern.test(header)) {
    return header;
  }

  return randomUUID();
}

@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware<HttpRequest, HttpResponse> {
  public constructor(
    private readonly correlationContext: CorrelationContextService,
    private readonly logger: StructuredLoggerService,
  ) {}

  public use(request: HttpRequest, response: HttpResponse, next: (error?: unknown) => void): void {
    const correlationId = resolveCorrelationId(request.headers[CORRELATION_ID_HEADER]);
    const startedAt = performance.now();

    response.setHeader(CORRELATION_ID_HEADER, correlationId);
    this.correlationContext.runRequest(
      { correlationId, method: request.method, path: getRequestPath(request) },
      () => {
        response.once('finish', () => {
          if (request.requestLogHandled === true) {
            return;
          }

          this.logger.logRequest({
            correlationId,
            durationMs: Number((performance.now() - startedAt).toFixed(3)),
            method: request.method,
            path: getRequestPath(request),
            statusCode: response.statusCode,
          });
        });

        next();
      },
    );
  }
}
