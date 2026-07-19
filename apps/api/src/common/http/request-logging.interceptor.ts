import {
  HttpException,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { performance } from 'node:perf_hooks';
import type { Observable } from 'rxjs';
import { finalize, tap } from 'rxjs';

import { CorrelationContextService } from '../context/correlation-context.service';
import { StructuredLoggerService } from '../logging/structured-logger.service';
import { getRequestPath, type HttpRequest, type HttpResponse } from './http.types';

function getErrorStatus(error: unknown): number {
  return error instanceof HttpException ? error.getStatus() : 500;
}

@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  public constructor(
    private readonly correlationContext: CorrelationContextService,
    private readonly logger: StructuredLoggerService,
  ) {}

  public intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<HttpRequest>();
    const response = context.switchToHttp().getResponse<HttpResponse>();
    const startedAt = performance.now();
    let errorStatus: number | undefined;

    request.requestLogHandled = true;

    return next.handle().pipe(
      tap({
        error: (error: unknown) => {
          errorStatus = getErrorStatus(error);
        },
      }),
      finalize(() => {
        this.logger.logRequest({
          correlationId: this.correlationContext.getCorrelationId() ?? 'unavailable',
          durationMs: Number((performance.now() - startedAt).toFixed(3)),
          method: request.method,
          path: getRequestPath(request),
          statusCode: errorStatus ?? response.statusCode,
        });
      }),
    );
  }
}
