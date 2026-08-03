import type { MetadataRoute } from 'next';

import { absoluteSiteUrl, siteConfig, type SiteConfig } from '@web/lib/site-config';

const privatePrefixes = [
  '/admin',
  '/dashboard',
  '/drones',
  '/flight-logs',
  '/flight-plans',
  '/forbidden',
  '/login',
  '/register',
  '/settings',
] as const;

export function createRobots(config: SiteConfig): MetadataRoute.Robots {
  if (!config.allowIndexing) {
    return { rules: { disallow: '/', userAgent: '*' } };
  }

  return {
    rules: {
      allow: '/',
      disallow: [...privatePrefixes],
      userAgent: '*',
    },
    sitemap: absoluteSiteUrl('/sitemap.xml', config),
  };
}

export default function robots(): MetadataRoute.Robots {
  return createRobots(siteConfig);
}
