import {
  Catch,
  HttpException,
  HttpStatus,
  Optional,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { MulterError } from 'multer';

import { CorrelationContextService } from '../context/correlation-context.service';
import { redactSensitiveText, StructuredLoggerService } from '../logging/structured-logger.service';
import {
  API_ERROR_CODES,
  type ApiErrorCode,
  type ApiErrorResponse,
  type ApiFieldError,
} from './api-error-response';
import { RuntimeErrorTrackerService } from '../operations/runtime-error-tracker.service';
import { OperationalMetricsService } from '../operations/operational-metrics.service';
import { CORRELATION_ID_HEADER } from './correlation-id.middleware';
import {
  getRequestPath,
  getRequestRouteTemplate,
  type HttpRequest,
  type HttpResponse,
} from './http.types';

type NormalizedError = Readonly<{
  code: ApiErrorCode;
  details: readonly string[];
  message: string;
  statusCode: number;
  fieldErrors?: readonly ApiFieldError[];
  retryAfterSeconds?: number;
}>;

const errorByStatus = new Map<number, Readonly<{ code: ApiErrorCode; message: string }>>([
  [HttpStatus.BAD_REQUEST, { code: API_ERROR_CODES.BAD_REQUEST, message: 'Request is invalid' }],
  [
    HttpStatus.UNAUTHORIZED,
    { code: API_ERROR_CODES.UNAUTHORIZED, message: 'Authentication is required' },
  ],
  [HttpStatus.FORBIDDEN, { code: API_ERROR_CODES.FORBIDDEN, message: 'Access is forbidden' }],
  [HttpStatus.NOT_FOUND, { code: API_ERROR_CODES.NOT_FOUND, message: 'Resource was not found' }],
  [
    HttpStatus.METHOD_NOT_ALLOWED,
    { code: API_ERROR_CODES.METHOD_NOT_ALLOWED, message: 'Method is not allowed' },
  ],
  [
    HttpStatus.REQUEST_TIMEOUT,
    { code: API_ERROR_CODES.REQUEST_TIMEOUT, message: 'Request timed out' },
  ],
  [
    HttpStatus.SERVICE_UNAVAILABLE,
    { code: API_ERROR_CODES.SERVICE_UNAVAILABLE, message: 'Service is temporarily unavailable' },
  ],
  [
    HttpStatus.CONFLICT,
    { code: API_ERROR_CODES.CONFLICT, message: 'Request conflicts with current state' },
  ],
  [
    HttpStatus.UNPROCESSABLE_ENTITY,
    { code: API_ERROR_CODES.UNPROCESSABLE_ENTITY, message: 'Request could not be processed' },
  ],
  [
    HttpStatus.TOO_MANY_REQUESTS,
    { code: API_ERROR_CODES.TOO_MANY_REQUESTS, message: 'Too many requests' },
  ],
]);

function getValidationDetails(response: string | object): readonly string[] {
  if (typeof response !== 'object' || response === null || !('message' in response)) {
    return [];
  }

  const message = response.message;

  if (!Array.isArray(message)) {
    return [];
  }

  return message
    .filter((detail): detail is string => typeof detail === 'string')
    .slice(0, 50)
    .map((detail) => redactSensitiveText(detail.slice(0, 500)));
}

const apiErrorCodes = new Set<string>(Object.values(API_ERROR_CODES));

function getExplicitError(response: string | object): Readonly<{
  code?: ApiErrorCode;
  details?: readonly string[];
  fieldErrors?: readonly ApiFieldError[];
  message?: string;
  retryAfterSeconds?: number;
}> {
  if (typeof response !== 'object' || response === null) {
    return {};
  }

  const candidateCode =
    'code' in response && typeof response.code === 'string' ? response.code : undefined;
  const code =
    candidateCode !== undefined && apiErrorCodes.has(candidateCode)
      ? (candidateCode as ApiErrorCode)
      : undefined;

  if (code === undefined) {
    return {};
  }

  const message =
    'message' in response && typeof response.message === 'string' ? response.message : undefined;
  const details =
    'details' in response && Array.isArray(response.details)
      ? response.details
          .filter((detail): detail is string => typeof detail === 'string')
          .slice(0, 50)
          .map((detail) => redactSensitiveText(detail.slice(0, 120)))
      : undefined;
  const fieldErrors =
    'fieldErrors' in response && Array.isArray(response.fieldErrors)
      ? response.fieldErrors
          .flatMap((fieldError): ApiFieldError[] => {
            if (typeof fieldError !== 'object' || fieldError === null) return [];
            const candidate = fieldError as Readonly<Record<string, unknown>>;
            const fieldCode = candidate.code;
            const fieldPath = candidate.path;
            if (
              typeof fieldCode !== 'string' ||
              !/^[A-Z0-9_]{1,120}$/.test(fieldCode) ||
              typeof fieldPath !== 'string' ||
              !/^[A-Za-z0-9_.\[\]-]{1,240}$/.test(fieldPath)
            ) {
              return [];
            }
            return [{ code: fieldCode, path: fieldPath }];
          })
          .slice(0, 50)
      : undefined;
  const retryAfterSeconds =
    'retryAfterSeconds' in response &&
    typeof response.retryAfterSeconds === 'number' &&
    Number.isSafeInteger(response.retryAfterSeconds) &&
    response.retryAfterSeconds > 0
      ? response.retryAfterSeconds
      : undefined;

  return {
    code,
    ...(details !== undefined ? { details } : {}),
    ...(fieldErrors !== undefined ? { fieldErrors } : {}),
    ...(message !== undefined ? { message: redactSensitiveText(message.slice(0, 500)) } : {}),
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
  };
}

function getMultipartBoundaryError(
  response: string | object,
  statusCode: number,
): Readonly<{ code: ApiErrorCode; message: string }> | undefined {
  const message =
    typeof response === 'object' && response !== null && 'message' in response
      ? response.message
      : undefined;
  if (statusCode === Number(HttpStatus.PAYLOAD_TOO_LARGE) && message === 'File too large') {
    return {
      code: API_ERROR_CODES.FLIGHT_LOG_UPLOAD_TOO_LARGE,
      message: 'The CSV file is too large',
    };
  }
  if (statusCode === Number(HttpStatus.BAD_REQUEST) && typeof message === 'string') {
    if (message.startsWith('Too many files') || message === 'Unexpected field - file') {
      return {
        code: API_ERROR_CODES.FLIGHT_LOG_UPLOAD_MULTIPLE_FILES,
        message: 'Upload exactly one CSV file',
      };
    }
    if (
      /^(?:Unexpected field|Too many parts|Field name too long|Field value too long|Too many fields|Field name missing|Multipart:)/.test(
        message,
      )
    ) {
      return { code: API_ERROR_CODES.VALIDATION_ERROR, message: 'Multipart request is invalid' };
    }
  }
  return undefined;
}

function isPayloadTooLargeError(exception: unknown): boolean {
  return (
    exception instanceof Error &&
    'type' in exception &&
    exception.type === 'entity.too.large' &&
    'status' in exception &&
    exception.status === HttpStatus.PAYLOAD_TOO_LARGE
  );
}

function normalizeException(exception: unknown, path: string): NormalizedError {
  if (isPayloadTooLargeError(exception)) {
    const restrictedZoneImport = path.startsWith('/admin/restricted-zones/import');
    return {
      code: restrictedZoneImport
        ? API_ERROR_CODES.RESTRICTED_ZONE_IMPORT_TOO_LARGE
        : API_ERROR_CODES.BAD_REQUEST,
      details: [],
      message: restrictedZoneImport
        ? 'The GeoJSON import is too large'
        : 'Request body is too large',
      statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
    };
  }
  if (exception instanceof MulterError) {
    if (exception.code === 'LIMIT_FILE_SIZE')
      return {
        code: API_ERROR_CODES.FLIGHT_LOG_UPLOAD_TOO_LARGE,
        details: [],
        message: 'The CSV file is too large',
        statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
      };
    if (exception.code === 'LIMIT_FILE_COUNT')
      return {
        code: API_ERROR_CODES.FLIGHT_LOG_UPLOAD_MULTIPLE_FILES,
        details: [],
        message: 'Upload exactly one CSV file',
        statusCode: HttpStatus.BAD_REQUEST,
      };
    return {
      code: API_ERROR_CODES.VALIDATION_ERROR,
      details: [],
      message: 'Multipart request is invalid',
      statusCode: HttpStatus.BAD_REQUEST,
    };
  }
  if (!(exception instanceof HttpException)) {
    return {
      code: API_ERROR_CODES.INTERNAL_SERVER_ERROR,
      details: [],
      message: 'An unexpected error occurred',
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    };
  }

  const statusCode = exception.getStatus();
  const response = exception.getResponse();
  const multipartBoundary = getMultipartBoundaryError(response, statusCode);
  if (multipartBoundary !== undefined) {
    return { ...multipartBoundary, details: [], statusCode };
  }
  const validationDetails =
    statusCode === Number(HttpStatus.BAD_REQUEST) ? getValidationDetails(response) : [];

  if (validationDetails.length > 0) {
    return {
      code: API_ERROR_CODES.VALIDATION_ERROR,
      details: validationDetails,
      message: 'Request validation failed',
      statusCode,
    };
  }

  const explicit = getExplicitError(response);

  if (statusCode >= Number(HttpStatus.INTERNAL_SERVER_ERROR)) {
    if (statusCode === Number(HttpStatus.SERVICE_UNAVAILABLE) && explicit.code !== undefined) {
      return {
        code: explicit.code,
        details: explicit.details ?? [],
        message: explicit.message ?? 'Service is temporarily unavailable',
        statusCode,
      };
    }

    return {
      code: API_ERROR_CODES.INTERNAL_SERVER_ERROR,
      details: [],
      message: 'An unexpected error occurred',
      statusCode,
    };
  }

  const fallback = errorByStatus.get(statusCode) ?? {
    code: API_ERROR_CODES.BAD_REQUEST,
    message: 'Request could not be processed',
  };
  return {
    code: explicit.code ?? fallback.code,
    details: explicit.details ?? [],
    ...(explicit.fieldErrors === undefined ? {} : { fieldErrors: explicit.fieldErrors }),
    message: explicit.message ?? fallback.message,
    ...(explicit.retryAfterSeconds === undefined
      ? {}
      : { retryAfterSeconds: explicit.retryAfterSeconds }),
    statusCode,
  };
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  public constructor(
    private readonly correlationContext: CorrelationContextService,
    private readonly logger: StructuredLoggerService,
    @Optional() private readonly errors?: RuntimeErrorTrackerService,
    @Optional() private readonly metrics?: OperationalMetricsService,
  ) {}

  public catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<HttpRequest>();
    const response = http.getResponse<HttpResponse>();
    const correlationId = this.correlationContext.getCorrelationId() ?? randomUUID();
    const path = getRequestPath(request);
    const normalized = normalizeException(exception, path);
    const body: ApiErrorResponse = {
      success: false,
      error: {
        code: normalized.code,
        message: normalized.message,
        details: normalized.details,
        ...(normalized.fieldErrors === undefined ? {} : { fieldErrors: normalized.fieldErrors }),
        correlationId,
        ...(normalized.retryAfterSeconds === undefined
          ? {}
          : { retryAfterSeconds: normalized.retryAfterSeconds }),
      },
      timestamp: new Date().toISOString(),
      path,
    };

    response.setHeader(CORRELATION_ID_HEADER, correlationId);
    this.logger.logException(exception, {
      correlationId,
      method: request.method,
      path,
      statusCode: normalized.statusCode,
    });
    if (normalized.statusCode >= Number(HttpStatus.INTERNAL_SERVER_ERROR)) {
      this.errors?.capture(exception, {
        category: 'HTTP_UNEXPECTED_ERROR',
        component: `${request.method} ${getRequestRouteTemplate(request)}`,
        correlationId,
        errorCode: normalized.code,
      });
      this.metrics?.increment('http_errors_total', {
        errorCategory: normalized.code,
        method: request.method.toUpperCase(),
        route: getRequestRouteTemplate(request),
        statusClass: `${Math.floor(normalized.statusCode / 100)}xx`,
      });
    }
    response.status(normalized.statusCode).json(body);
  }
}
