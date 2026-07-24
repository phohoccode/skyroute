export type HttpRequest = {
  headers: Readonly<Record<string, string | string[] | undefined>>;
  method: string;
  baseUrl?: string;
  path?: string;
  requestLogHandled?: boolean;
  route?: Readonly<{ path?: string }>;
  url: string;
};

export type HttpResponse = {
  statusCode: number;
  json(body: unknown): void;
  once(event: 'finish', listener: () => void): void;
  setHeader(name: string, value: string): void;
  status(statusCode: number): HttpResponse;
};

export function getRequestPath(request: HttpRequest): string {
  const path = request.path ?? request.url.split('?', 1)[0];

  return path.length > 0 ? path : '/';
}

export function getRequestRouteTemplate(request: HttpRequest): string {
  const routePath = request.route?.path;
  if (typeof routePath === 'string' && routePath.length > 0) {
    return `${request.baseUrl ?? ''}${routePath}` || '/';
  }

  return getRequestPath(request)
    .split('/')
    .map((segment) =>
      /^\d+$/.test(segment) ||
      /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(segment) ||
      /^[0-9a-f]{24}$/i.test(segment)
        ? ':id'
        : segment,
    )
    .join('/');
}
