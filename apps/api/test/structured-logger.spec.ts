import { afterEach, describe, expect, it, vi } from 'vitest';

import { CorrelationContextService } from '@api/common/context/correlation-context.service';
import {
  redactSensitiveText,
  StructuredLoggerService,
} from '@api/common/logging/structured-logger.service';

describe('structured logging redaction', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('redacts common secret formats', () => {
    const redacted = redactSensitiveText(
      'Authorization: Bearer auth-value password=db-value token=token-value',
    );

    expect(redacted).not.toContain('auth-value');
    expect(redacted).not.toContain('db-value');
    expect(redacted).not.toContain('token-value');
    expect(redacted).toContain('[REDACTED]');
  });

  it('writes JSON logs with correlation ID while redacting error values', () => {
    const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const context = new CorrelationContextService();
    const logger = new StructuredLoggerService(context);

    context.run('logger-test-id', () => {
      logger.error('Database password=logger-secret', 'Error: token=logger-token', 'LoggerTest');
    });

    const chunk = write.mock.calls[0]?.[0];

    expect(typeof chunk).toBe('string');

    if (typeof chunk !== 'string') {
      throw new Error('Expected the logger to write a string');
    }

    expect(chunk).toContain('"correlationId":"logger-test-id"');
    expect(chunk).toContain('"level":"error"');
    expect(chunk).not.toContain('logger-secret');
    expect(chunk).not.toContain('logger-token');
  });

  it('redacts refresh tokens from error metadata and serialized exceptions', () => {
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const context = new CorrelationContextService();
    const logger = new StructuredLoggerService(context);
    const refreshToken = 'refresh-token-value-that-must-not-be-logged';

    context.run('refresh-token-redaction-test', () => {
      logger.logException(new Error(`refreshToken=${refreshToken}`), {
        correlationId: 'refresh-token-redaction-test',
        path: '/auth/refresh',
        refreshToken,
        statusCode: 401,
      });
    });

    const chunk = write.mock.calls[0]?.[0];

    expect(typeof chunk).toBe('string');
    expect(chunk).not.toContain(refreshToken);
    expect(chunk).toContain('[REDACTED]');
  });
});
