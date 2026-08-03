import {
  BadRequestException,
  HttpException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
  type ArgumentsHost,
} from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryFailedError } from 'typeorm';

import { CorrelationContextService } from '@api/common/context/correlation-context.service';
import type { ApiErrorResponse } from '@api/common/http/api-error-response';
import { ApiExceptionFilter } from '@api/common/http/api-exception.filter';
import type { HttpRequest, HttpResponse } from '@api/common/http/http.types';
import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';

function createResponse(): Readonly<{
  getBody: () => unknown;
  response: HttpResponse;
}> {
  let body: unknown;
  const response: HttpResponse = {
    statusCode: 200,
    json: (value) => {
      body = value;
    },
    once: () => undefined,
    setHeader: () => undefined,
    status: (statusCode) => {
      response.statusCode = statusCode;
      return response;
    },
  };

  return { getBody: () => body, response };
}

function createHost(request: HttpRequest, response: HttpResponse): ArgumentsHost {
  return {
    switchToHttp: () => ({
      getNext: <T>() => undefined as T,
      getRequest: <T>() => request as T,
      getResponse: <T>() => response as T,
    }),
  } as unknown as ArgumentsHost;
}

describe('ApiExceptionFilter', () => {
  beforeEach(() => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function execute(
    exception: unknown,
    url = '/missing?token=not-for-response',
  ): Readonly<{ body: ApiErrorResponse; statusCode: number }> {
    const context = new CorrelationContextService();
    const logger = new StructuredLoggerService(context);
    const filter = new ApiExceptionFilter(context, logger);
    const { getBody, response } = createResponse();
    const request: HttpRequest = {
      headers: {},
      method: 'GET',
      url,
    };

    context.run('filter-test-id', () => {
      filter.catch(exception, createHost(request, response));
    });

    return {
      body: getBody() as ApiErrorResponse,
      statusCode: response.statusCode,
    };
  }

  it('normalizes NestJS 404 responses without exposing the request query', () => {
    const result = execute(new NotFoundException('Cannot GET /missing'));

    expect(result.statusCode).toBe(404);
    expect(result.body.error.code).toBe('NOT_FOUND');
    expect(result.body.error.message).toBe('Resource was not found');
    expect(result.body.error.correlationId).toBe('filter-test-id');
    expect(result.body.path).toBe('/missing');
    expect(JSON.stringify(result.body)).not.toContain('not-for-response');
  });

  it('returns safe validation details', () => {
    const result = execute(
      new BadRequestException({
        message: ['name must be a string', 'password=validation-value'],
      }),
    );

    expect(result.statusCode).toBe(400);
    expect(result.body.error.code).toBe('VALIDATION_ERROR');
    expect(result.body.error.details).toEqual(['name must be a string', 'password=[REDACTED]']);
  });

  it('preserves allowlisted structured field errors without exposing raw messages', () => {
    const result = execute(
      new BadRequestException({
        code: 'SAFETY_RULE_VALIDATION_FAILED',
        fieldErrors: [
          { code: 'MISSING_FINDING_CODE', path: 'rules.1.condition.findingCodes' },
          { code: 'password=unsafe', path: 'rules.1.message' },
          { code: 'INVALID_PENALTY_CAP', path: 'rules[1].condition.maximumPenalty' },
        ],
        message: 'Safety rule validation failed.',
      }),
    );

    expect(result.statusCode).toBe(400);
    expect(result.body.error.code).toBe('SAFETY_RULE_VALIDATION_FAILED');
    expect(result.body.error.fieldErrors).toEqual([
      { code: 'MISSING_FINDING_CODE', path: 'rules.1.condition.findingCodes' },
      { code: 'INVALID_PENALTY_CAP', path: 'rules[1].condition.maximumPenalty' },
    ]);
    expect(JSON.stringify(result.body)).not.toContain('password=unsafe');
  });

  it('normalizes unexpected errors without returning stack traces', () => {
    const result = execute(new Error('password=internal-value'));

    expect(result.statusCode).toBe(500);
    expect(result.body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(result.body.error.message).toBe('An unexpected error occurred');
    expect(JSON.stringify(result.body)).not.toContain('internal-value');
    expect(JSON.stringify(result.body)).not.toContain('stack');
  });

  it('maps an oversized restricted-zone import to a safe 413 envelope', () => {
    const error = Object.assign(new Error('request entity too large'), {
      status: HttpStatus.PAYLOAD_TOO_LARGE,
      type: 'entity.too.large',
    });
    const result = execute(error, '/admin/restricted-zones/import/preview');

    expect(result.statusCode).toBe(413);
    expect(result.body.error.code).toBe('RESTRICTED_ZONE_IMPORT_TOO_LARGE');
    expect(result.body.error.message).toBe('The GeoJSON import is too large');
    expect(JSON.stringify(result.body)).not.toContain('request entity too large');
  });

  it('does not expose a database reference constraint failure', () => {
    const result = execute(
      new QueryFailedError(
        'DELETE FROM user_drones WHERE id = 1',
        [],
        new Error('ER_ROW_IS_REFERENCED: cannot delete parent row'),
      ),
    );

    expect(result.statusCode).toBe(500);
    expect(result.body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(JSON.stringify(result.body)).not.toContain('ER_ROW_IS_REFERENCED');
    expect(JSON.stringify(result.body)).not.toContain('DELETE FROM user_drones');
  });

  it('normalizes rate-limit errors without exposing request credentials', () => {
    const result = execute(
      new HttpException(
        {
          code: 'AUTH_RATE_LIMITED',
          message: 'Too many requests. password=hidden-value',
          retryAfterSeconds: 31,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      ),
    );

    expect(result.statusCode).toBe(429);
    expect(result.body.error.code).toBe('AUTH_RATE_LIMITED');
    expect(result.body.error.message).toBe('Too many requests. password=[REDACTED]');
    expect(result.body.error.retryAfterSeconds).toBe(31);
    expect(JSON.stringify(result.body)).not.toContain('hidden-value');
  });

  it('preserves an explicit safe service-unavailable error envelope', () => {
    const result = execute(
      new ServiceUnavailableException({
        code: 'ANALYSIS_QUEUE_UNAVAILABLE',
        message: 'Analysis is temporarily unavailable. Try again shortly.',
      }),
    );

    expect(result.statusCode).toBe(503);
    expect(result.body.error.code).toBe('ANALYSIS_QUEUE_UNAVAILABLE');
    expect(result.body.error.message).toBe(
      'Analysis is temporarily unavailable. Try again shortly.',
    );
  });
});
