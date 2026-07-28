'use client';

import NextTopLoader, { type NextTopLoaderProps } from 'nextjs-toploader';

import { motionDuration, motionEasing } from '@web/lib/motion';

export const appTopLoaderConfig = {
  color: 'var(--primary)',
  crawl: true,
  crawlSpeed: motionDuration.normal,
  easing: motionEasing.standard,
  height: 3,
  initialPosition: 0.08,
  shadow: false,
  showForHashAnchor: false,
  showSpinner: false,
  speed: motionDuration.normal,
  template: '<div class="bar" role="bar" aria-hidden="true"><div class="peg"></div></div>',
  zIndex: 30,
} satisfies NextTopLoaderProps;

export function AppTopLoader() {
  return <NextTopLoader {...appTopLoaderConfig} />;
}
