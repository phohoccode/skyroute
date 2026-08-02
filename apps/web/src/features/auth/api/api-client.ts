type ApiErrorEnvelope = Readonly<{
  error: Readonly<{
    code: string;
    correlationId: string;
    details: readonly string[];
    message: string;
  }>;
  path: string;
  success: false;
  timestamp: string;
}>;

export class ApiClientError extends Error {
  public constructor(
    message: string,
    public readonly options: Readonly<{
      code: string;
      correlationId: string | null;
      details?: readonly string[];
      retryAfterSeconds?: number;
      status: number;
    }>,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

function getRetryAfterSeconds(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value)) {
    return undefined;
  }

  const seconds = Number(value);

  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : undefined;
}

function isApiErrorEnvelope(value: unknown): value is ApiErrorEnvelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    'success' in value &&
    value.success === false &&
    'error' in value &&
    typeof value.error === 'object' &&
    value.error !== null &&
    'code' in value.error &&
    typeof value.error.code === 'string' &&
    'message' in value.error &&
    typeof value.error.message === 'string'
  );
}

export function getApiBaseUrl(): string {
  const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/$/, '');

  if (baseUrl === undefined || baseUrl.length === 0) {
    throw new ApiClientError('SkyRoute chưa được cấu hình đầy đủ', {
      code: 'API_NOT_CONFIGURED',
      correlationId: null,
      status: 0,
    });
  }

  return baseUrl;
}

type RequestJsonOptions = Readonly<{
  accessToken?: string;
  fetcher?: typeof fetch;
  init?: RequestInit;
}>;

export async function requestJson<T>(
  path: string,
  { accessToken, fetcher = fetch, init }: RequestJsonOptions = {},
): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('accept', 'application/json');

  if (accessToken !== undefined) {
    headers.set('authorization', `Bearer ${accessToken}`);
  }

  const response = await fetcher(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers,
  });
  const payload: unknown = await response.json().catch(() => null);
  const correlationId = response.headers.get('x-correlation-id');
  const retryAfterSeconds = getRetryAfterSeconds(response.headers.get('retry-after'));

  if (!response.ok) {
    if (isApiErrorEnvelope(payload)) {
      throw new ApiClientError(payload.error.message, {
        code: payload.error.code,
        correlationId: payload.error.correlationId ?? correlationId,
        details: payload.error.details,
        ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
        status: response.status,
      });
    }

    throw new ApiClientError('Không thể hoàn tất yêu cầu', {
      code: 'API_REQUEST_FAILED',
      correlationId,
      ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
      status: response.status,
    });
  }

  return payload as T;
}

export async function requestStream(
  path: string,
  { accessToken, fetcher = fetch, init }: RequestJsonOptions = {},
): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('accept', 'text/event-stream');
  if (accessToken !== undefined) headers.set('authorization', `Bearer ${accessToken}`);
  const response = await fetcher(`${getApiBaseUrl()}${path}`, { ...init, headers });
  if (response.ok) return response;
  const payload: unknown = await response.json().catch(() => null);
  if (isApiErrorEnvelope(payload)) {
    throw new ApiClientError(payload.error.message, {
      code: payload.error.code,
      correlationId: payload.error.correlationId ?? response.headers.get('x-correlation-id'),
      details: payload.error.details,
      status: response.status,
    });
  }
  throw new ApiClientError('Không thể mở luồng tiến trình phân tích', {
    code: 'API_REQUEST_FAILED',
    correlationId: response.headers.get('x-correlation-id'),
    status: response.status,
  });
}
