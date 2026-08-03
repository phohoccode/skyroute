import type { MetadataRoute } from 'next';

import { SITE_DESCRIPTION, SITE_NAME } from '@web/lib/site-config';

export default function manifest(): MetadataRoute.Manifest {
  return {
    background_color: '#ffffff',
    description: SITE_DESCRIPTION,
    display: 'standalone',
    lang: 'vi',
    name: SITE_NAME,
    short_name: SITE_NAME,
    start_url: '/',
    theme_color: '#0f172a',
  };
}
