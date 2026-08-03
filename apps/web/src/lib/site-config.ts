import type { Metadata } from 'next';

export const SITE_NAME = 'SkyRoute';
export const SITE_LOCALE = 'vi_VN';
export const SITE_DESCRIPTION =
  'SkyRoute hỗ trợ lập kế hoạch và đánh giá chuyến bay drone dựa trên lộ trình, pin, thời tiết, địa hình và khu vực hạn chế.';
export const SOCIAL_IMAGE = {
  alt: 'Toàn cảnh khu vực khảo sát ven biển với drone đang bay',
  height: 916,
  path: '/images/skyroute-hero-aerial.png',
  width: 1717,
} as const;

export type SiteConfig = Readonly<{
  allowIndexing: boolean;
  description: string;
  locale: string;
  name: string;
  url: URL;
}>;

export type SiteEnvironment = Readonly<{
  allowIndexing?: string;
  siteUrl?: string;
}>;

const localFallbackUrl = 'http://localhost:3000';

function parseSiteUrl(value: string | undefined): URL | null {
  const normalized = value?.trim().replace(/\/+$/, '');
  if (normalized === undefined || normalized.length === 0) return null;

  let url: URL;
  try {
    url = new URL(normalized);
  } catch {
    throw new Error('NEXT_PUBLIC_SITE_URL phải là URL HTTP hoặc HTTPS tuyệt đối.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error(
      'NEXT_PUBLIC_SITE_URL phải là URL HTTP hoặc HTTPS công khai, không chứa credential.',
    );
  }
  url.pathname = '/';
  url.search = '';
  url.hash = '';
  return url;
}

export function createSiteConfig(environment: SiteEnvironment): SiteConfig {
  const allowIndexing = environment.allowIndexing?.trim() === 'true';
  const configuredUrl = parseSiteUrl(environment.siteUrl);

  if (allowIndexing && configuredUrl === null) {
    throw new Error('NEXT_PUBLIC_SITE_URL là bắt buộc khi NEXT_PUBLIC_ALLOW_INDEXING=true.');
  }
  if (
    allowIndexing &&
    (configuredUrl?.protocol !== 'https:' || configuredUrl.hostname === 'localhost')
  ) {
    throw new Error(
      'Chỉ được bật indexing với NEXT_PUBLIC_SITE_URL dùng HTTPS và không phải localhost.',
    );
  }

  return {
    allowIndexing,
    description: SITE_DESCRIPTION,
    locale: SITE_LOCALE,
    name: SITE_NAME,
    url: configuredUrl ?? new URL(localFallbackUrl),
  };
}

export const siteConfig = createSiteConfig({
  allowIndexing: process.env.NEXT_PUBLIC_ALLOW_INDEXING,
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
});

export const noIndexRobots: Metadata['robots'] = {
  follow: false,
  index: false,
};

export const indexRobots: Metadata['robots'] = {
  follow: true,
  googleBot: {
    follow: true,
    index: true,
    'max-image-preview': 'large',
    'max-snippet': -1,
    'max-video-preview': -1,
  },
  index: true,
};

export function absoluteSiteUrl(path = '/', config: SiteConfig = siteConfig): string {
  return new URL(path, config.url).toString();
}
