import type { NextConfig } from 'next';

export type WebSecurityHeaderEnvironment = Readonly<{
  apiBaseUrl?: string;
  hstsEnabled: boolean;
  mapStyleUrl?: string;
  objectStorageEndpoint?: string;
  production: boolean;
}>;

const defaultMapStyleUrl = 'https://tiles.openfreemap.org/styles/liberty';

type Header = Readonly<{ key: string; value: string }>;

function externalOrigin(name: string, value: string | undefined): string | undefined {
  if (value === undefined || value.trim().length === 0) return undefined;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new Error('unsupported URL');
    }
    return url.origin;
  } catch {
    throw new Error(`${name} must be an absolute HTTP(S) URL without credentials.`);
  }
}

function uniqueSources(values: ReadonlyArray<string | undefined>): string {
  return [...new Set(values.filter((value): value is string => value !== undefined))].join(' ');
}

export function createWebSecurityHeaders(environment: WebSecurityHeaderEnvironment): Header[] {
  const apiOrigin = externalOrigin('NEXT_PUBLIC_API_BASE_URL', environment.apiBaseUrl);
  const mapOrigin = externalOrigin(
    'NEXT_PUBLIC_MAP_STYLE_URL',
    environment.mapStyleUrl?.trim() || defaultMapStyleUrl,
  );
  const objectStorageOrigin = externalOrigin(
    'OBJECT_STORAGE_ENDPOINT',
    environment.objectStorageEndpoint,
  );
  const policy = [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    `script-src ${uniqueSources(["'self'", "'unsafe-inline'"])}`,
    `style-src ${uniqueSources(["'self'", "'unsafe-inline'"])}`,
    `img-src ${uniqueSources(["'self'", 'data:', 'blob:', mapOrigin, objectStorageOrigin])}`,
    `connect-src ${uniqueSources(["'self'", apiOrigin, mapOrigin])}`,
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
  ].join('; ');

  return [
    { key: 'Content-Security-Policy', value: policy },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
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

const securityHeaders = createWebSecurityHeaders({
  apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL,
  hstsEnabled: process.env.SECURITY_HSTS_ENABLED === 'true',
  mapStyleUrl: process.env.NEXT_PUBLIC_MAP_STYLE_URL,
  objectStorageEndpoint: process.env.OBJECT_STORAGE_ENDPOINT,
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
