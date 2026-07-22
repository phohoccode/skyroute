import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';

function portOf(address: string | AddressInfo | null): number {
  if (address === null || typeof address === 'string') throw new Error('Expected a TCP address');
  return address.port;
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolvePromise);
  });
  const port = portOf(server.address());
  await new Promise<void>((resolvePromise, reject) =>
    server.close((error) => (error ? reject(error) : resolvePromise())),
  );
  return port;
}

async function waitForWeb(endpoint: string, child: ChildProcess): Promise<void> {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Next exited with code ${child.exitCode}`);
    try {
      const response = await fetch(endpoint);
      if (response.status < 500) return;
    } catch {
      // The production server may still be binding its port.
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 250));
  }
  throw new Error('Next production server did not become ready');
}

async function stop(child: ChildProcess | undefined): Promise<void> {
  if (child === undefined || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([
    new Promise<void>((resolvePromise) => child.once('exit', () => resolvePromise())),
    new Promise<void>((resolvePromise) => setTimeout(resolvePromise, 5_000)),
  ]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

async function run(): Promise<void> {
  const webRoot = resolve(process.cwd(), '../web');
  const nextBinary = resolve(webRoot, 'node_modules/next/dist/bin/next');
  const port = await freePort();
  let child: ChildProcess | undefined;
  let output = '';

  try {
    child = spawn(
      process.execPath,
      [nextBinary, 'start', webRoot, '--hostname', '127.0.0.1', '--port', String(port)],
      { env: { ...process.env, NODE_ENV: 'production' }, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const collect = (chunk: Buffer) => {
      output = `${output}${chunk.toString()}`.slice(-20_000);
    };
    child.stdout?.on('data', collect);
    child.stderr?.on('data', collect);

    const endpoint = `http://127.0.0.1:${port}`;
    await waitForWeb(endpoint, child);
    const landingResponse = await fetch(endpoint);
    const landing = await landingResponse.text();
    assert.equal(landingResponse.status, 200);
    for (const expected of [
      'SkyRoute',
      'Plan drone flights',
      'Planning support, not flight approval',
      'Operator checks still apply',
    ]) {
      assert.ok(landing.includes(expected), `Landing content missing: ${expected}`);
    }
    for (const forbidden of [
      'guaranteed safe',
      'autopilot',
      'legal approval service',
      'real-time flight monitoring',
      'testimonial',
      'trusted by',
    ]) {
      assert.equal(landing.toLowerCase().includes(forbidden), false, forbidden);
    }

    for (const path of [
      '/login',
      '/register',
      '/dashboard',
      '/flight-plans',
      '/flight-logs',
      '/admin/users',
    ]) {
      const response = await fetch(`${endpoint}${path}`, { redirect: 'manual' });
      assert.ok(response.status >= 200 && response.status < 400, `${path}: ${response.status}`);
    }
    const missing = await fetch(`${endpoint}/m13-landing-responsive-missing`);
    assert.equal(missing.status, 404);

    const files = await Promise.all(
      [
        'src/features/flight-plans/components/flight-plan-list-page.tsx',
        'src/features/flight-logs/components/flight-log-list-page.tsx',
        'src/features/admin/components/admin-users-page.tsx',
        'src/features/admin/components/admin-restricted-zones-page.tsx',
        'src/features/admin/components/admin-safety-rules-page.tsx',
        'src/features/admin/components/admin-audit-page.tsx',
      ].map((path) => readFile(resolve(webRoot, path), 'utf8')),
    );
    for (const source of files) {
      assert.match(source, /md:hidden/);
      assert.match(source, /hidden[^"']*md:block/);
      assert.match(source, /<table/);
    }
    const skeletons = await readFile(
      resolve(webRoot, 'src/components/shared/loading-skeletons.tsx'),
      'utf8',
    );
    assert.match(skeletons, /motion-reduce:animate-none/);
    assert.doesNotMatch(skeletons, /<button|<a\s/);
    assert.equal(output.includes('placeholder fixture'), false);
  } finally {
    await stop(child);
  }
}

run()
  .then(() => process.stdout.write('M13 landing and responsive verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    process.exitCode = 1;
  });
