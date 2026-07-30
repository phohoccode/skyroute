import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const webRoot = fileURLToPath(new URL('../', import.meta.url));
const pnpmScript = process.env.npm_execpath;
if (pnpmScript === undefined) throw new Error('pnpm executable path is unavailable');

function command(args, cwd = webRoot) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [pnpmScript, ...args], {
      cwd,
      shell: false,
      stdio: 'inherit',
    });
    child.once('error', reject);
    child.once('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`pnpm ${args.join(' ')} exited with ${code}`)),
    );
  });
}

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
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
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
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null)
        throw new Error(`Next production exited with ${child.exitCode}:\n${output.join('')}`);
      try {
        const response = await fetch(`${baseUrl}/admin/restricted-zones`, {
          redirect: 'manual',
        });
        if (response.status < 500) break;
      } catch {
        // Next production is still starting.
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    for (const route of ['/admin/restricted-zones', '/admin/restricted-zones/1']) {
      const response = await fetch(`${baseUrl}${route}`, { redirect: 'manual' });
      if (response.status >= 500) throw new Error(`${route} returned HTTP ${response.status}`);
      const body = await response.text();
      if (/Application error|Internal Server Error|__next_error__/.test(body))
        throw new Error(`${route} rendered a Next.js runtime error response`);
    }
    if (/hydration failed|uncaught exception|unhandled rejection/i.test(output.join('')))
      throw new Error(`Next production reported a runtime error:\n${output.join('')}`);
  } finally {
    await stop(child);
  }
}

await command([
  'exec',
  'vitest',
  'run',
  '--config',
  'test/vitest.config.ts',
  'test/restricted-zone-map-canvas.spec.tsx',
  'test/restricted-zone-geometry-editor.spec.tsx',
  'test/admin-restricted-zone-form.spec.tsx',
  'test/admin-restricted-zones.spec.tsx',
  'test/map-lazy-boundaries.spec.tsx',
  'test/ui-dialog.spec.tsx',
  'test/ui-dialog-architecture.spec.ts',
  'test/navigation-and-boundaries.spec.tsx',
]);
await command(['build']);
await command(['--dir', '../..', 'run', 'verify:m14-client-bundle']);
await productionSmoke();
console.log('Restricted Zone geometry editor verifier passed.');
