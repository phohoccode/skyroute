import { render, screen } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type { NextTopLoaderProps } from 'nextjs-toploader';
import { describe, expect, it, vi } from 'vitest';

import { appTopLoaderConfig, AppTopLoader } from '@web/components/navigation/app-top-loader';
import { motionDuration, motionEasing } from '@web/lib/motion';

const topLoaderSpy = vi.hoisted(() => vi.fn());

vi.mock('nextjs-toploader', () => ({
  default: (props: NextTopLoaderProps) => {
    topLoaderSpy(props);
    return <div data-testid="app-top-loader" />;
  },
}));

const globalsCss = readFileSync(resolve(process.cwd(), 'src/app/globals.css'), 'utf8');
const rootLayoutSource = readFileSync(resolve(process.cwd(), 'src/app/layout.tsx'), 'utf8');
const appShellSource = readFileSync(
  resolve(process.cwd(), 'src/components/shared/app-shell.tsx'),
  'utf8',
);

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(?:ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

describe('AppTopLoader', () => {
  it('uses the shared theme and motion tokens without a spinner or hash navigation', () => {
    render(<AppTopLoader />);

    expect(screen.getByTestId('app-top-loader')).toBeInTheDocument();
    expect(topLoaderSpy).toHaveBeenCalledWith(appTopLoaderConfig);
    expect(appTopLoaderConfig).toMatchObject({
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
      zIndex: 30,
    });
    expect(appTopLoaderConfig.template).toContain('aria-hidden="true"');
    expect(appTopLoaderConfig.template).toContain('role="bar"');
    expect(appTopLoaderConfig.template).not.toContain('spinner');
  });

  it('is mounted exactly once by the server root layout before application providers', () => {
    expect(rootLayoutSource).not.toMatch(/^\s*['"]use client['"]/);
    expect(rootLayoutSource.match(/<AppTopLoader \/>/g)).toHaveLength(1);
    expect(rootLayoutSource.indexOf('<AppTopLoader />')).toBeLessThan(
      rootLayoutSource.indexOf('<QueryProvider>'),
    );
    expect(appShellSource).toContain("useRouter } from 'nextjs-toploader/app'");
    expect(appShellSource).not.toContain('Router.events');
  });

  it('reduces progress movement without hiding the loading state', () => {
    expect(globalsCss).toContain('@media (prefers-reduced-motion: reduce)');
    expect(globalsCss).toContain('#nprogress .bar');
    expect(globalsCss).toContain('transition-duration: 1ms !important');
    expect(globalsCss).toContain('#nprogress .peg');
    expect(globalsCss).toContain('display: none');
  });

  it('has one loader integration and no competing NProgress controller', () => {
    const sourceRoot = resolve(process.cwd(), 'src');
    const sources = sourceFiles(sourceRoot).map((path) => ({
      path: relative(sourceRoot, path).replaceAll('\\', '/'),
      text: readFileSync(path, 'utf8'),
    }));
    const loaderComponents = sources.filter(({ text }) =>
      text.includes("from 'nextjs-toploader';"),
    );

    expect(loaderComponents.map(({ path }) => path)).toEqual([
      'components/navigation/app-top-loader.tsx',
    ]);
    expect(
      sources.filter(({ text }) => /\bNProgress\.(?:start|done|inc|set|remove)\s*\(/.test(text)),
    ).toEqual([]);
    expect(
      sources.filter(({ text }) => /document\.addEventListener\(\s*['"]click['"]/.test(text)),
    ).toEqual([]);
    expect(rootLayoutSource).not.toMatch(/<AppTopLoader[^>]*\bkey=/);
  });
});
