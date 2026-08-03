import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { metadata as adminMetadata } from '@web/app/(admin)/layout';
import { metadata as workspaceMetadata } from '@web/app/(app)/layout';
import { metadata as rootMetadata, viewport } from '@web/app/layout';
import { metadata as loginMetadata } from '@web/app/login/page';
import manifest from '@web/app/manifest';
import { createLandingMetadata, createWebsiteStructuredData } from '@web/app/page';
import { createRobots } from '@web/app/robots';
import { metadata as registerMetadata } from '@web/app/register/page';
import { createSitemap } from '@web/app/sitemap';
import {
  SOCIAL_IMAGE,
  absoluteSiteUrl,
  createSiteConfig,
  type SiteConfig,
} from '@web/lib/site-config';

function createProductionConfig(): SiteConfig {
  return createSiteConfig({
    allowIndexing: 'true',
    siteUrl: ' https://skyroute.example.test/ ',
  });
}

describe('site SEO configuration', () => {
  it('defaults to a local, non-indexable configuration', () => {
    const config = createSiteConfig({});

    expect(config.allowIndexing).toBe(false);
    expect(config.url.toString()).toBe('http://localhost:3000/');
  });

  it('normalizes an explicit production URL', () => {
    const config = createProductionConfig();

    expect(config.allowIndexing).toBe(true);
    expect(config.url.toString()).toBe('https://skyroute.example.test/');
    expect(absoluteSiteUrl('/sitemap.xml', config)).toBe(
      'https://skyroute.example.test/sitemap.xml',
    );
  });

  it.each([
    [{ allowIndexing: 'true' }, /NEXT_PUBLIC_SITE_URL/],
    [{ allowIndexing: 'true', siteUrl: 'http://skyroute.example.test' }, /HTTPS/],
    [{ allowIndexing: 'true', siteUrl: 'https://localhost:3000' }, /localhost/],
    [{ allowIndexing: 'true', siteUrl: 'not-a-url' }, /URL HTTP/],
    [{ allowIndexing: 'true', siteUrl: 'https://user:password@example.test' }, /credential/],
  ])('rejects unsafe indexing configuration %#', (environment, message) => {
    expect(() => createSiteConfig(environment)).toThrow(message);
  });

  it('does not enable indexing for non-explicit values', () => {
    expect(
      createSiteConfig({
        allowIndexing: 'TRUE',
        siteUrl: 'https://skyroute.example.test',
      }).allowIndexing,
    ).toBe(false);
  });
});

describe('public landing metadata', () => {
  it('provides canonical, social and index metadata in the main production environment', () => {
    const metadata = createLandingMetadata(createProductionConfig());

    expect(metadata.alternates).toEqual({ canonical: '/' });
    expect(metadata.title).toBe('SkyRoute - Lập kế hoạch và đánh giá chuyến bay drone');
    expect(metadata.robots).toMatchObject({ follow: true, index: true });
    expect(metadata.openGraph).toMatchObject({
      images: [
        {
          alt: SOCIAL_IMAGE.alt,
          height: SOCIAL_IMAGE.height,
          url: SOCIAL_IMAGE.path,
          width: SOCIAL_IMAGE.width,
        },
      ],
      locale: 'vi_VN',
      siteName: 'SkyRoute',
      type: 'website',
      url: '/',
    });
    expect(metadata.twitter).toMatchObject({
      card: 'summary_large_image',
      images: [SOCIAL_IMAGE.path],
    });
  });

  it('keeps the landing page noindex outside the main production environment', () => {
    const metadata = createLandingMetadata(
      createSiteConfig({ siteUrl: 'https://preview.example.test' }),
    );

    expect(metadata.robots).toEqual({ follow: false, index: false });
  });

  it('emits minimal WebSite structured data without user or invented review data', () => {
    const structuredData = createWebsiteStructuredData(createProductionConfig());

    expect(structuredData).toEqual({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      description: expect.any(String),
      inLanguage: 'vi',
      name: 'SkyRoute',
      url: 'https://skyroute.example.test/',
    });
    expect(structuredData).not.toHaveProperty('aggregateRating');
    expect(structuredData).not.toHaveProperty('offers');
  });

  it('references a local social image that exists', () => {
    expect(existsSync(resolve(process.cwd(), 'public', SOCIAL_IMAGE.path.slice(1)))).toBe(true);
  });
});

describe('private route metadata', () => {
  it('uses a safe noindex default at the root', () => {
    expect(rootMetadata).toMatchObject({
      applicationName: 'SkyRoute',
      manifest: '/manifest.webmanifest',
      robots: { follow: false, index: false },
      title: {
        default: 'SkyRoute - Lập kế hoạch bay drone',
        template: '%s | SkyRoute',
      },
    });
    expect(viewport).toMatchObject({ colorScheme: 'light dark' });
  });

  it.each([
    ['login', loginMetadata],
    ['register', registerMetadata],
    ['workspace', workspaceMetadata],
    ['admin', adminMetadata],
  ])('keeps %s routes noindex without social previews', (_scope, metadata) => {
    expect(metadata.robots).toEqual({ follow: false, index: false });
    expect(metadata.openGraph).toBeNull();
    expect(metadata.twitter).toBeNull();
    expect(JSON.stringify(metadata)).not.toMatch(/@|flight plan id|safety score/i);
  });
});

describe('crawler endpoints', () => {
  it('disallows the whole site and omits a sitemap outside main production', () => {
    const config = createSiteConfig({ siteUrl: 'https://preview.example.test' });

    expect(createRobots(config)).toEqual({
      rules: { disallow: '/', userAgent: '*' },
    });
    expect(createSitemap(config)).toEqual([]);
  });

  it('publishes only the public landing page in main production', () => {
    const config = createProductionConfig();
    const robots = createRobots(config);
    const sitemap = createSitemap(config);

    expect(robots).toEqual({
      rules: {
        allow: '/',
        disallow: [
          '/admin',
          '/dashboard',
          '/drones',
          '/flight-logs',
          '/flight-plans',
          '/forbidden',
          '/login',
          '/register',
          '/settings',
        ],
        userAgent: '*',
      },
      sitemap: 'https://skyroute.example.test/sitemap.xml',
    });
    expect(sitemap).toEqual([{ url: 'https://skyroute.example.test/' }]);
    expect(JSON.stringify(sitemap)).not.toMatch(
      /admin|dashboard|drones|flight-logs|flight-plans|login|register|settings/,
    );
  });
});

describe('web manifest', () => {
  it('declares the Vietnamese SkyRoute web application without nonexistent icons', () => {
    expect(manifest()).toMatchObject({
      display: 'standalone',
      lang: 'vi',
      name: 'SkyRoute',
      short_name: 'SkyRoute',
      start_url: '/',
    });
    expect(manifest()).not.toHaveProperty('icons');
  });
});
