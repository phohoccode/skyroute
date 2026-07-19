export type HttpRequest = {
  headers: Readonly<Record<string, string | string[] | undefined>>;
  method: string;
  path?: string;
  requestLogHandled?: boolean;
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
