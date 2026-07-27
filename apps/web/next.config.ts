import { config } from 'dotenv';
import type { NextConfig } from 'next';
import { resolve } from 'node:path';

export type WebSecurityHeaderEnvironment = Readonly<{
  apiBaseUrl?: string;
  hstsEnabled: boolean;
  mapStyleUrl?: string;
  production: boolean;
}>;

type Header = Readonly<{ key: string; value: string }>;

function externalOrigin(value: string | undefined): string | undefined {
  if (value === undefined || value.trim().length === 0) return undefined;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

function uniqueSources(values: ReadonlyArray<string | undefined>): string {
  return [...new Set(values.filter((value): value is string => value !== undefined))].join(' ');
}

export function createWebSecurityHeaders(environment: WebSecurityHeaderEnvironment): Header[] {
  const apiOrigin = externalOrigin(environment.apiBaseUrl);
  const mapOrigin = externalOrigin(environment.mapStyleUrl);
  const policy = [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    `script-src ${uniqueSources(["'self'", "'unsafe-inline'"])}`,
    `style-src ${uniqueSources(["'self'", "'unsafe-inline'"])}`,
    `img-src ${uniqueSources(["'self'", 'data:', 'blob:', mapOrigin])}`,
    `connect-src ${uniqueSources(["'self'", apiOrigin, mapOrigin])}`,
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
  ].join('; ');

  return [
    { key: 'Content-Security-Policy', value: policy },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    ...(environment.production && environment.hstsEnabled
      ? [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains',
          },
        ]
      : []),
  ];
}

// The workspace keeps shared development configuration at its root, outside the Next app root.
config({ path: resolve(__dirname, '../..', '.env'), quiet: true });

const securityHeaders = createWebSecurityHeaders({
  apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL,
  hstsEnabled: process.env.SECURITY_HSTS_ENABLED === 'true',
  mapStyleUrl: process.env.NEXT_PUBLIC_MAP_STYLE_URL,
  production: process.env.NODE_ENV === 'production',
});

const nextConfig: NextConfig = {
  distDir: process.env.SKYROUTE_NEXT_DIST_DIR ?? '.next',
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
