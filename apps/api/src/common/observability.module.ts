import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';

import { CorrelationContextService } from './context/correlation-context.service';
import { ApiExceptionFilter } from './http/api-exception.filter';
import { CorrelationIdMiddleware } from './http/correlation-id.middleware';
import { RequestLoggingInterceptor } from './http/request-logging.interceptor';
import { SecurityHeadersMiddleware } from './http/security-headers.middleware';
import { StructuredLoggerService } from './logging/structured-logger.service';

@Global()
@Module({
  providers: [
    CorrelationContextService,
    CorrelationIdMiddleware,
    StructuredLoggerService,
    SecurityHeadersMiddleware,
    {
      provide: APP_INTERCEPTOR,
      useClass: RequestLoggingInterceptor,
    },
    {
      provide: APP_FILTER,
      useClass: ApiExceptionFilter,
    },
  ],
  exports: [
    CorrelationContextService,
    CorrelationIdMiddleware,
    SecurityHeadersMiddleware,
    StructuredLoggerService,
  ],
})
export class ObservabilityModule {}
