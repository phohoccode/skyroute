import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { CorrelationContextService } from '@api/common/context/correlation-context.service';
import { RequestLoggingInterceptor } from '@api/common/http/request-logging.interceptor';
import type { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import { OperationalMetricsService } from '@api/common/operations/operational-metrics.service';

describe('request metrics', () => {
  it('records normalized route and status labels without entity IDs', async () => {
    const request = {
      headers: {},
      method: 'GET',
      url: '/flight-plans/11111111-1111-4111-8111-111111111111',
    };
    const response = { statusCode: 200 };
    const context = {
      getType: () => 'http',
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext;
    const logger = { logRequest: vi.fn() } as unknown as StructuredLoggerService;
    const metrics = new OperationalMetricsService();
    const interceptor = new RequestLoggingInterceptor(
      new CorrelationContextService(),
      logger,
      metrics,
    );

    await lastValueFrom(interceptor.intercept(context, { handle: () => of('ok') } as CallHandler));

    expect(metrics.snapshot()).toContainEqual(
      expect.objectContaining({
        labels: { method: 'GET', route: '/flight-plans/:id', statusClass: '2xx' },
        name: 'http_requests_total',
      }),
    );
    expect(JSON.stringify(metrics.snapshot())).not.toContain('11111111-1111');
  });
});
