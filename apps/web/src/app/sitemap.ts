import type { MetadataRoute } from 'next';

import { absoluteSiteUrl, siteConfig, type SiteConfig } from '@web/lib/site-config';

export function createSitemap(config: SiteConfig): MetadataRoute.Sitemap {
  return config.allowIndexing ? [{ url: absoluteSiteUrl('/', config) }] : [];
}

export default function sitemap(): MetadataRoute.Sitemap {
  return createSitemap(siteConfig);
}
