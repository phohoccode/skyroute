import { Inject, Injectable, Optional, type NestMiddleware } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';

import { appConfig } from '@api/config/app.config';

import type { HttpRequest, HttpResponse } from './http.types';

type SecureHttpRequest = HttpRequest & Readonly<{ secure?: boolean }>;

export const API_CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

@Injectable()
export class SecurityHeadersMiddleware implements NestMiddleware {
  public constructor(
    @Inject(appConfig.KEY)
    @Optional()
    private readonly config?: ConfigType<typeof appConfig>,
  ) {}

  public use(request: SecureHttpRequest, response: HttpResponse, next: () => void): void {
    response.setHeader('Content-Security-Policy', API_CONTENT_SECURITY_POLICY);
    response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (
      this.config?.nodeEnvironment === 'production' &&
      this.config.hstsEnabled &&
      request.secure === true
    ) {
      response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  }
}
