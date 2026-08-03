import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, resolve } from 'node:path';

const workspaceRoot = resolve(__dirname, '../../..');
const webRoot = resolve(workspaceRoot, 'apps/web');
const nextRoot = resolve(webRoot, '.next');
const allowedPublicEnvironment = new Set([
  'NEXT_PUBLIC_ALLOW_INDEXING',
  'NEXT_PUBLIC_API_BASE_URL',
  'NEXT_PUBLIC_DEBUG_FLIGHT_PLAN_WIZARD',
  'NEXT_PUBLIC_MAP_DEBUG',
  'NEXT_PUBLIC_MAP_STYLE_URL',
  'NEXT_PUBLIC_SITE_URL',
]);
const canaries = {
  DB_PASSWORD: 'm14-canary-db-password-4fd7c911',
  JWT_ACCESS_SECRET: 'm14-canary-jwt-access-secret-4fd7c911-at-least-32',
  OBJECT_STORAGE_ACCESS_KEY: 'm14-canary-minio-access-4fd7c911',
  OBJECT_STORAGE_SECRET_KEY: 'm14-canary-minio-secret-4fd7c911',
  REDIS_PASSWORD: 'm14-canary-redis-password-4fd7c911',
  WEATHER_PROVIDER_API_KEY: 'm14-canary-provider-key-4fd7c911',
} as const;
const refreshTokenCanary = 'm14-refresh-token-fixture-4fd7c911';
const textExtensions = new Set(['.css', '.html', '.js', '.json', '.map', '.rsc', '.txt']);

function filesUnder(path: string): string[] {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const child = resolve(path, entry.name);
    return entry.isDirectory() ? filesUnder(child) : [child];
  });
}

function exposedBuildFiles(): string[] {
  const roots = [resolve(nextRoot, 'static'), resolve(nextRoot, 'server/app')];
  const manifests = [
    'app-build-manifest.json',
    'build-manifest.json',
    'routes-manifest.json',
    'server/app-paths-manifest.json',
  ].map((path) => resolve(nextRoot, path));
  return [
    ...roots.flatMap((root) => filesUnder(root)),
    ...manifests.filter((path) => {
      try {
        return statSync(path).isFile();
      } catch {
        return false;
      }
    }),
  ].filter((path) => textExtensions.has(extname(path)) || path.endsWith('.rsc'));
}

function assertPublicEnvironmentBoundary(): void {
  const sourceFiles = filesUnder(resolve(webRoot, 'src')).filter((path) =>
    ['.ts', '.tsx'].includes(extname(path)),
  );
  const observed = new Set<string>();
  for (const path of sourceFiles) {
    const content = readFileSync(path, 'utf8');
    for (const match of content.matchAll(/process\.env\.(NEXT_PUBLIC_[A-Z0-9_]+)/g)) {
      if (match[1] !== undefined) observed.add(match[1]);
    }
  }
  assert.deepEqual([...observed].sort(), [...allowedPublicEnvironment].sort());
}

export function scanM14ClientBuild(): Readonly<{ filesScanned: number }> {
  assertPublicEnvironmentBoundary();
  const files = exposedBuildFiles();
  assert.ok(files.length > 0, 'Expected production client assets to scan');
  const exactSecrets = [
    ...Object.entries(canaries),
    ['REFRESH_TOKEN', refreshTokenCanary],
  ] as const;
  const forbiddenPatterns = [
    { label: 'PEM private key', pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
    {
      label: 'JWT material',
      pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/,
    },
    { label: 'AWS-style access key', pattern: /\bAKIA[A-Z0-9]{16}\b/ },
    {
      label: 'database URL with credentials',
      pattern: /\b(?:mysql|postgres(?:ql)?):\/\/[^\s/:]+:[^\s@]+@/i,
    },
  ] as const;

  for (const path of files) {
    const content = readFileSync(path, 'utf8');
    for (const [name, value] of exactSecrets) {
      assert.equal(content.includes(value), false, `${name} canary leaked into ${path}`);
    }
    for (const { label, pattern } of forbiddenPatterns) {
      assert.equal(pattern.test(content), false, `${label} leaked into ${path}`);
    }
  }
  return { filesScanned: files.length };
}

function buildAndScan(): void {
  const executable = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
  const result = spawnSync(executable, ['--filter', '@skyroute/web', 'build'], {
    cwd: workspaceRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      ...canaries,
      M14_REFRESH_TOKEN_CANARY: refreshTokenCanary,
      NODE_ENV: 'production',
    },
    shell: process.platform === 'win32',
    stdio: 'pipe',
  });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) {
    process.stderr.write(result.stdout ?? '');
    process.stderr.write(result.stderr ?? '');
    throw new Error(`Web production build failed with status ${String(result.status)}`);
  }
  const resultSummary = scanM14ClientBuild();
  process.stdout.write(`M14 client bundle scan passed (${resultSummary.filesScanned} files).\n`);
}

if (require.main === module) buildAndScan();
