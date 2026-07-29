import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const webRoot = fileURLToPath(new URL('../', import.meta.url));
const pnpmScript = process.env.npm_execpath;
if (pnpmScript === undefined) throw new Error('pnpm executable path is unavailable');

const smokeRoutes = [
  '/dashboard',
  '/flight-plans',
  '/flight-logs',
  '/admin/users',
  '/admin/restricted-zones',
  '/admin/safety-rules',
  '/admin',
];

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('Expected a TCP address');
  await new Promise((resolve, reject) =>
    server.close((error) => (error === undefined ? resolve() : reject(error))),
  );
  return address.port;
}

const port =
  process.env.UI_STATUS_BADGE_VERIFY_PORT === undefined
    ? await freePort()
    : Number(process.env.UI_STATUS_BADGE_VERIFY_PORT);
const baseUrl = `http://127.0.0.1:${port}`;

function command(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [pnpmScript, ...args], {
      cwd: webRoot,
      shell: false,
      stdio: 'inherit',
    });
    child.once('error', reject);
    child.once('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`pnpm ${args.join(' ')} exited with ${code}`)),
    );
  });
}

async function waitForServer(child, output) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null)
      throw new Error(`Next production exited with ${child.exitCode}:\n${output.join('')}`);
    try {
      const response = await fetch(`${baseUrl}/dashboard`, { redirect: 'manual' });
      if (response.status < 500) return;
    } catch {
      // The production server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error('Next production did not become ready within 30 seconds.');
}

async function stop(child) {
  if (child.exitCode !== null) return;
  if (process.platform === 'win32') {
    await new Promise((resolve) => {
      const killer = spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], {
        shell: false,
        stdio: 'ignore',
      });
      killer.once('exit', resolve);
      killer.once('error', resolve);
    });
    return;
  }
  child.kill('SIGTERM');
}

async function productionSmoke() {
  const output = [];
  const child = spawn(
    process.execPath,
    [pnpmScript, 'exec', 'next', 'start', '-H', '127.0.0.1', '-p', String(port)],
    {
      cwd: webRoot,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  child.stdout.on('data', (chunk) => output.push(String(chunk)));
  child.stderr.on('data', (chunk) => output.push(String(chunk)));
  try {
    await waitForServer(child, output);
    for (const route of smokeRoutes) {
      const response = await fetch(`${baseUrl}${route}`, { redirect: 'manual' });
      if (response.status >= 500) throw new Error(`${route} returned HTTP ${response.status}`);
      const body = await response.text();
      if (/Application error|Internal Server Error|__next_error__/.test(body))
        throw new Error(`${route} rendered a Next.js runtime error response`);
    }
    const serverOutput = output.join('');
    if (/hydration failed|uncaught exception|unhandled rejection/i.test(serverOutput))
      throw new Error(`Next production reported a runtime error:\n${serverOutput}`);
  } finally {
    await stop(child);
  }
}

await command(['run', 'verify:ui-status-badges:static']);
await command([
  'exec',
  'vitest',
  'run',
  '--config',
  'test/vitest.config.ts',
  'test/status-badge.spec.tsx',
  'test/status-presentations.spec.ts',
  'test/admin-pages.spec.tsx',
  'test/admin-audit-status.spec.tsx',
  'test/admin-restricted-zones.spec.tsx',
  'test/admin-safety-rules.spec.tsx',
  'test/dashboard-page.spec.tsx',
  'test/flight-plan-list-page.spec.tsx',
  'test/flight-log-pages.spec.tsx',
  'test/restricted-zone-results.spec.tsx',
  'test/route-map.spec.tsx',
]);
await command(['build']);
await productionSmoke();
console.log(`UI status badge verifier passed (${smokeRoutes.length} production routes).`);
