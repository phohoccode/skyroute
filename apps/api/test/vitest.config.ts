import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const apiRoot = fileURLToPath(new URL('../', import.meta.url));

export default defineConfig({
  root: apiRoot,
  resolve: {
    alias: {
      '@api': fileURLToPath(new URL('../src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['test/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'html'],
      reportsDirectory: 'coverage',
      include: ['src/**/*.ts'],
    },
  },
});
