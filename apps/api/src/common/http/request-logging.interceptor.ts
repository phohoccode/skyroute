import {
  HttpException,
  Injectable,
  Optional,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { performance } from 'node:perf_hooks';
import type { Observable } from 'rxjs';
import { finalize, tap } from 'rxjs';

import { CorrelationContextService } from '../context/correlation-context.service';
import { StructuredLoggerService } from '../logging/structured-logger.service';
import { OperationalMetricsService } from '../operations/operational-metrics.service';
import {
  getRequestPath,
  getRequestRouteTemplate,
  type HttpRequest,
  type HttpResponse,
} from './http.types';

function getErrorStatus(error: unknown): number {
  return error instanceof HttpException ? error.getStatus() : 500;
}

@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  private inFlight = 0;

  public constructor(
    private readonly correlationContext: CorrelationContextService,
    private readonly logger: StructuredLoggerService,
    @Optional() private readonly metrics?: OperationalMetricsService,
  ) {}

  public intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<HttpRequest>();
    const response = context.switchToHttp().getResponse<HttpResponse>();
    const startedAt = performance.now();
    let errorStatus: number | undefined;
    const route = getRequestRouteTemplate(request);

    request.requestLogHandled = true;
    this.inFlight += 1;
    this.metrics?.setGauge('http_requests_in_flight', this.inFlight);

    return next.handle().pipe(
      tap({
        error: (error: unknown) => {
          errorStatus = getErrorStatus(error);
        },
      }),
      finalize(() => {
        const statusCode = errorStatus ?? response.statusCode;
        const statusClass = `${Math.floor(statusCode / 100)}xx`;
        const durationMs = performance.now() - startedAt;
        this.inFlight = Math.max(0, this.inFlight - 1);
        this.metrics?.setGauge('http_requests_in_flight', this.inFlight);
        this.metrics?.increment('http_requests_total', {
          method: request.method.toUpperCase(),
          route,
          statusClass,
        });
        this.metrics?.observe('http_request_duration_ms', durationMs, {
          method: request.method.toUpperCase(),
          route,
          statusClass,
        });
        if (statusCode === 429) {
          this.metrics?.increment('http_rate_limited_total', {
            method: request.method.toUpperCase(),
            route,
            statusClass,
          });
        }
        this.logger.logRequest({
          correlationId: this.correlationContext.getCorrelationId() ?? 'unavailable',
          durationMs: Number(durationMs.toFixed(3)),
          method: request.method,
          path: getRequestPath(request),
          statusCode,
        });
      }),
    );
  }
}
