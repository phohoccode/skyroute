import { Injectable, type LoggerService } from '@nestjs/common';

import { CorrelationContextService } from '../context/correlation-context.service';

type StructuredLogLevel = 'debug' | 'error' | 'fatal' | 'info' | 'verbose' | 'warn';
type StructuredLogMetadata = Readonly<Record<string, unknown>>;

const sensitiveKeyPattern =
  /authorization|cookie|set-cookie|password|passwordhash|secret|clientsecret|privatekey|token|credential|api[-_]?key|access[-_]?key|databaseurl|connectionstring/i;

const jwtPattern = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;

export function redactSensitiveText(value: string): string {
  return value
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(jwtPattern, '[REDACTED_JWT]')
    .replace(
      /((?:authorization|cookie|password|secret|token|credential|api[-_]?key)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
      '$1[REDACTED]',
    )
    .replace(/(https?:\/\/)[^\s/:@]+:[^\s@]+@/gi, '$1[REDACTED]@');
}

export function sanitizeForLog(
  value: unknown,
  key?: string,
  depth = 0,
  seen = new WeakSet<object>(),
): unknown {
  if (key !== undefined && sensitiveKeyPattern.test(key)) {
    return '[REDACTED]';
  }

  if (typeof value === 'string') {
    return redactSensitiveText(value);
  }

  if (
    value === null ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'undefined'
  ) {
    return value;
  }

  if (typeof value === 'bigint') {
    return value.toString();
  }

  if (value instanceof Error) {
    return {
      message: redactSensitiveText(value.message),
      name: value.name,
      ...('cause' in value ? { cause: sanitizeForLog(value.cause, 'cause', depth + 1, seen) } : {}),
    };
  }

  if (depth >= 5) {
    return '[TRUNCATED]';
  }

  if (typeof value === 'object') {
    if (seen.has(value)) {
      return '[CIRCULAR]';
    }

    seen.add(value);

    if (Array.isArray(value)) {
      return value.slice(0, 50).map((item) => sanitizeForLog(item, undefined, depth + 1, seen));
    }

    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .slice(0, 50)
        .map(([entryKey, entryValue]) => [
          entryKey,
          sanitizeForLog(entryValue, entryKey, depth + 1, seen),
        ]),
    );
  }

  if (typeof value === 'symbol') {
    return value.description ?? 'symbol';
  }

  if (typeof value === 'function') {
    return value.name.length > 0 ? value.name : 'function';
  }

  return '[UNSERIALIZABLE]';
}

function getMessage(message: unknown): string {
  if (message instanceof Error) {
    return redactSensitiveText(message.message);
  }

  if (typeof message === 'string') {
    return redactSensitiveText(message);
  }

  if (typeof message === 'number' || typeof message === 'boolean') {
    return String(message);
  }

  return 'NestJS log event';
}

@Injectable()
export class StructuredLoggerService implements LoggerService {
  public constructor(private readonly correlationContext: CorrelationContextService) {}

  public log(message: unknown, ...optionalParams: unknown[]): void {
    this.write('info', message, this.getNestMetadata(optionalParams));
  }

  public error(message: unknown, ...optionalParams: unknown[]): void {
    const [stack, ...remainingParams] = optionalParams;
    const metadata = this.getNestMetadata(remainingParams);

    this.write('error', message, {
      ...metadata,
      ...(typeof stack === 'string' ? { stack: redactSensitiveText(stack) } : {}),
    });
  }

  public warn(message: unknown, ...optionalParams: unknown[]): void {
    this.write('warn', message, this.getNestMetadata(optionalParams));
  }

  public debug(message: unknown, ...optionalParams: unknown[]): void {
    this.write('debug', message, this.getNestMetadata(optionalParams));
  }

  public verbose(message: unknown, ...optionalParams: unknown[]): void {
    this.write('verbose', message, this.getNestMetadata(optionalParams));
  }

  public fatal(message: unknown, ...optionalParams: unknown[]): void {
    this.write('fatal', message, this.getNestMetadata(optionalParams));
  }

  public logRequest(metadata: StructuredLogMetadata & { statusCode: number }): void {
    const level =
      metadata.statusCode >= 500 ? 'error' : metadata.statusCode >= 400 ? 'warn' : 'info';

    this.write(level, 'HTTP request completed', metadata);
  }

  public logException(
    exception: unknown,
    metadata: StructuredLogMetadata & { statusCode: number },
  ): void {
    const error = exception instanceof Error ? exception : undefined;
    const level = metadata.statusCode >= 500 ? 'error' : 'warn';

    this.write(level, 'HTTP exception handled', {
      ...metadata,
      errorType: error?.name ?? typeof exception,
      ...(metadata.statusCode >= 500 && error?.stack !== undefined
        ? { stack: redactSensitiveText(error.stack) }
        : {}),
    });
  }

  private getNestMetadata(optionalParams: readonly unknown[]): StructuredLogMetadata {
    if (optionalParams.length === 0) {
      return {};
    }

    const context = optionalParams.at(-1);

    return {
      ...(typeof context === 'string' ? { context } : {}),
      ...(optionalParams.length > 1 ? { parameters: optionalParams.slice(0, -1) } : {}),
    };
  }

  private write(
    level: StructuredLogLevel,
    message: unknown,
    metadata: StructuredLogMetadata,
  ): void {
    const entry = sanitizeForLog({
      timestamp: new Date().toISOString(),
      level,
      message: getMessage(message),
      correlationId: this.correlationContext.getCorrelationId() ?? null,
      ...metadata,
    });
    const serialized = `${JSON.stringify(entry)}\n`;

    if (level === 'error' || level === 'fatal') {
      process.stderr.write(serialized);
      return;
    }

    process.stdout.write(serialized);
  }
}
