import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const sourceRoot = join(root, 'src');
const buildDirectoryName = '.next-motion';
const buildRoot = join(root, buildDirectoryName);
const nextEnvPath = join(root, 'next-env.d.ts');
const originalNextEnv = existsSync(nextEnvPath) ? readFileSync(nextEnvPath, 'utf8') : null;
const allowlist = JSON.parse(
  readFileSync(join(import.meta.dirname, 'ui-motion-allowlist.json'), 'utf8'),
);
const focusedTests = [
  'test/ui-motion.spec.tsx',
  'test/app-shell.spec.tsx',
  'test/admin-shell.spec.tsx',
  'test/loading-skeletons.spec.tsx',
  'test/flight-plan-list-page.spec.tsx',
  'test/flight-plan-wizard.spec.tsx',
  'test/route-editor.spec.tsx',
  'test/route-map.spec.tsx',
  'test/map-lazy-boundaries.spec.tsx',
  'test/m14-accessibility-planner.spec.tsx',
];
const smokeRoutes = [
  '/',
  '/dashboard',
  '/flight-plans',
  '/flight-plans/new',
  '/flight-plans/motion-smoke/report',
  '/flight-logs',
  '/admin',
];

function files(directory, extensions) {
  const result = [];
  if (!existsSync(directory)) return result;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...files(path, extensions));
    else if (extensions.some((extension) => entry.name.endsWith(extension))) result.push(path);
  }
  return result;
}

function normalizedPath(file) {
  return relative(root, file).replaceAll('\\', '/');
}

function allowlisted(pattern, file) {
  const path = normalizedPath(file);
  return allowlist.some(
    (entry) =>
      entry.pattern === pattern && (entry.scope === undefined || path.startsWith(entry.scope)),
  );
}

function validateAllowlist() {
  const invalid = allowlist.filter(
    (entry) =>
      typeof entry?.pattern !== 'string' ||
      entry.pattern.trim().length === 0 ||
      typeof entry?.reason !== 'string' ||
      entry.reason.trim().length < 12 ||
      (entry.scope !== undefined &&
        (typeof entry.scope !== 'string' ||
          entry.scope.trim().length === 0 ||
          entry.scope.includes('*'))),
  );
  if (invalid.length > 0) throw new Error('UI motion allowlist contains invalid entries.');
  const keys = allowlist.map((entry) => `${entry.pattern}\u0000${entry.scope ?? ''}`);
  if (new Set(keys).size !== keys.length) throw new Error('UI motion allowlist has duplicates.');
}

function staticAudit() {
  validateAllowlist();
  const sourceFiles = files(sourceRoot, ['.css', '.ts', '.tsx']);
  const violations = [];
  for (const file of sourceFiles) {
    const content = readFileSync(file, 'utf8');
    if (/\btransition-all\b/.test(content)) {
      violations.push(`${normalizedPath(file)} uses transition-all.`);
    }
    for (const match of content.matchAll(/\bduration-(\d+)\b/g)) {
      if (Number(match[1]) > 400) {
        violations.push(`${normalizedPath(file)} uses a ${match[1]}ms Tailwind duration.`);
      }
    }
    for (const match of content.matchAll(/\bdelay-(\d+)\b/g)) {
      if (Number(match[1]) > 200) {
        violations.push(`${normalizedPath(file)} uses a ${match[1]}ms positive delay.`);
      }
    }
    for (const pattern of ['animate-pulse', 'animate-spin', 'requestAnimationFrame']) {
      if (content.includes(pattern) && !allowlisted(pattern, file)) {
        violations.push(`${normalizedPath(file)} uses ${pattern} without a documented exception.`);
      }
    }
    if (/\bsetInterval\s*\(/.test(content)) {
      violations.push(
        `${normalizedPath(file)} uses setInterval; frame-driven UI motion is prohibited.`,
      );
    }
  }

  const globals = readFileSync(join(sourceRoot, 'app', 'globals.css'), 'utf8');
  const requiredGlobalPatterns = [
    '--motion-duration-instant: 80ms',
    '--motion-duration-fast: 140ms',
    '--motion-duration-normal: 200ms',
    '--motion-duration-slow: 280ms',
    '@media (prefers-reduced-motion: reduce)',
    '.motion-action',
    '.motion-dialog-enter',
    '.motion-sheet-enter',
    '.animate-pulse',
    '.animate-spin',
    'animation: none !important',
  ];
  for (const pattern of requiredGlobalPatterns) {
    if (!globals.includes(pattern)) violations.push(`globals.css is missing ${pattern}.`);
  }

  const requiredComponentMotion = [
    ['components/shared/viewport-shell.tsx', 'motion-page-enter'],
    ['components/shared/app-shell.tsx', 'motion-sheet-enter'],
    ['features/admin/components/admin-shell.tsx', 'motion-sheet-enter'],
    ['features/admin/components/admin-ui.tsx', 'motion-dialog-enter'],
    ['features/flight-plans/components/flight-plan-wizard.tsx', 'motion-step-enter'],
    ['features/flight-plans/components/route-editor.tsx', 'motion-state-enter'],
    ['features/flight-plans/components/route-map.tsx', 'mapMotionDuration'],
  ];
  for (const [path, pattern] of requiredComponentMotion) {
    if (!readFileSync(join(sourceRoot, path), 'utf8').includes(pattern)) {
      violations.push(`${path} is missing ${pattern}.`);
    }
  }

  const packageJson = readFileSync(join(root, 'package.json'), 'utf8');
  if (/framer-motion|@react-spring|motion\/react/.test(packageJson)) {
    violations.push(
      'A JavaScript animation package was added even though CSS motion is sufficient.',
    );
  }
  if (violations.length > 0) throw new Error(violations.join('\n'));
  return sourceFiles.length;
}

function run(command, args, environment = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    env: { ...process.env, ...environment },
    shell: process.platform === 'win32',
    stdio: 'inherit',
  });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited ${result.status}.`);
}

function focusedTest() {
  run('pnpm', ['exec', 'vitest', 'run', '--config', 'test/vitest.config.ts', ...focusedTests]);
}

function productionBuild() {
  rmSync(buildRoot, { force: true, recursive: true });
  run('pnpm', ['exec', 'next', 'build'], { SKYROUTE_NEXT_DIST_DIR: buildDirectoryName });
}

function bundleAudit() {
  const chunksRoot = join(buildRoot, 'static', 'chunks');
  const chunkFiles = files(chunksRoot, ['.js']);
  if (chunkFiles.length === 0) throw new Error('No production JavaScript chunks were generated.');
  const totalBytes = chunkFiles.reduce((total, file) => total + statSync(file).size, 0);
  const output = chunkFiles.map((file) => readFileSync(file, 'utf8')).join('\n');
  if (/framer-motion|@react-spring/.test(output)) {
    throw new Error('Production chunks unexpectedly contain an animation framework.');
  }
  return { chunks: chunkFiles.length, totalBytes };
}

async function availablePort() {
  return await new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        server.close();
        reject(new Error('Could not allocate a local smoke-test port.'));
        return;
      }
      server.close(() => resolvePort(address.port));
    });
  });
}

async function waitForServer(origin, output) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(origin, { redirect: 'manual' });
      if (response.status < 500) return;
    } catch {
      // The process may still be binding the port.
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  }
  throw new Error(`Next production server did not become ready.\n${output.join('')}`);
}

async function productionSmoke() {
  const port = await availablePort();
  const origin = `http://127.0.0.1:${port}`;
  const output = [];
  const child = spawn('pnpm', ['exec', 'next', 'start', '-H', '127.0.0.1', '-p', String(port)], {
    cwd: root,
    env: { ...process.env, SKYROUTE_NEXT_DIST_DIR: buildDirectoryName },
    shell: process.platform === 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.on('data', (chunk) => output.push(String(chunk)));
  child.stderr?.on('data', (chunk) => output.push(String(chunk)));

  try {
    await waitForServer(origin, output);
    for (const route of smokeRoutes) {
      const response = await fetch(`${origin}${route}`, { redirect: 'manual' });
      const body = await response.text();
      if (response.status >= 500 || body.length < 100 || /Internal Server Error/i.test(body)) {
        throw new Error(`${route} failed HTTP smoke with status ${response.status}.`);
      }
    }
    const serverOutput = output.join('');
    if (/hydration failed|unhandled rejection|uncaught exception/i.test(serverOutput)) {
      throw new Error(`Runtime smoke found a server error.\n${serverOutput}`);
    }
    return { origin, routes: smokeRoutes.length };
  } finally {
    if (child.exitCode === null && child.pid !== undefined) {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
      } else {
        child.kill('SIGTERM');
      }
    }
  }
}

try {
  const sourceFiles = staticAudit();
  focusedTest();
  productionBuild();
  const bundle = bundleAudit();
  const smoke = await productionSmoke();
  console.log(
    `UI motion verification passed (${sourceFiles} source files, ${focusedTests.length} focused test files, ${bundle.chunks} JS chunks / ${bundle.totalBytes} bytes, ${smoke.routes} HTTP routes at ${smoke.origin}, ${allowlist.length} documented exceptions).`,
  );
} finally {
  rmSync(buildRoot, { force: true, recursive: true });
  if (originalNextEnv === null) rmSync(nextEnvPath, { force: true });
  else writeFileSync(nextEnvPath, originalNextEnv, 'utf8');
}
