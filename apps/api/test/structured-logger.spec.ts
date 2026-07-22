import { afterEach, describe, expect, it, vi } from 'vitest';

import { CorrelationContextService } from '@api/common/context/correlation-context.service';
import {
  redactSensitiveText,
  sanitizeForLog,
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

  it('redacts nested, mixed-case, array, URL, JWT and Error cause credentials without mutation', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.signature-value';
    const source = {
      safeEntityId: '42',
      nested: {
        AccessToken: jwt,
        values: [
          { cOoKiE: 'session=private-cookie' },
          { databaseUrl: 'mysql://root:database-password@localhost/skyroute' },
          { minioAccessKey: 'minio-access-key-canary' },
          { providerApiKey: 'provider-api-key-canary' },
        ],
      },
      error: new Error('provider failed', {
        cause: new Error(`authorization=Bearer ${jwt}`),
      }),
    };

    const sanitized = JSON.stringify(sanitizeForLog(source));

    for (const secret of [
      jwt,
      'private-cookie',
      'database-password',
      'minio-access-key-canary',
      'provider-api-key-canary',
    ]) {
      expect(sanitized).not.toContain(secret);
    }
    expect(sanitized).toContain('safeEntityId');
    expect(sanitized).toContain('42');
    expect(source.nested.AccessToken).toBe(jwt);
  });

  it('handles circular objects without crashing or logging their credentials', () => {
    const circular: Record<string, unknown> = { password: 'circular-password' };
    circular.self = circular;

    expect(() => JSON.stringify(sanitizeForLog(circular))).not.toThrow();
    const output = JSON.stringify(sanitizeForLog(circular));
    expect(output).not.toContain('circular-password');
    expect(output).toContain('[CIRCULAR]');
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
