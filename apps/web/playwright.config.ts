import { defineConfig } from '@playwright/test';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const artifactRoot = resolve(tmpdir(), 'skyroute-map-runtime-artifacts');

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: true,
  workers: 1,
  reporter: [['list'], ['json', { outputFile: resolve(artifactRoot, 'map-runtime-results.json') }]],
  outputDir: resolve(artifactRoot, 'playwright'),
  timeout: 90_000,
  use: {
    baseURL: process.env.SKYROUTE_MAP_E2E_WEB_URL ?? 'http://localhost:3010',
    channel: 'chrome',
    contextOptions: {
      recordHar: {
        content: 'omit',
        mode: 'full',
        path: resolve(artifactRoot, 'map-runtime-network.har'),
      },
    },
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
  },
});
