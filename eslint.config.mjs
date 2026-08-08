import eslint from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypeScript from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier/flat';
import globals from 'globals';
import { fileURLToPath } from 'node:url';
import tseslint from 'typescript-eslint';

const webRoot = fileURLToPath(new URL('./apps/web/', import.meta.url));

const typeScriptRules = {
  '@typescript-eslint/consistent-type-imports': [
    'error',
    {
      fixStyle: 'inline-type-imports',
      prefer: 'type-imports',
    },
  ],
  '@typescript-eslint/no-explicit-any': 'error',
};

export default defineConfig([
  globalIgnores([
    '**/node_modules/**',
    '**/.next/**',
    '**/.next-*/**',
    '**/dist/**',
    '**/coverage/**',
    '**/*.tsbuildinfo',
    'docs/**',
  ]),
  {
    files: ['*.mjs'],
    extends: [eslint.configs.recommended],
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    files: ['apps/web/**/*.{js,mjs,cjs,ts,tsx}'],
    extends: [nextVitals, nextTypeScript],
    settings: {
      next: {
        rootDir: webRoot,
      },
    },
    rules: typeScriptRules,
  },
  {
    files: ['apps/api/**/*.ts'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: typeScriptRules,
  },
  prettier,
]);
