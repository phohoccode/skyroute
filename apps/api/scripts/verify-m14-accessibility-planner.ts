import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { extname, resolve } from 'node:path';

function portOf(address: string | AddressInfo | null): number {
  if (address === null || typeof address === 'string') throw new Error('Expected TCP address');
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

async function walk(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  return (
    await Promise.all(
      entries.map((entry) => {
        const path = resolve(directory, entry.name);
        return entry.isDirectory() ? walk(path) : Promise.resolve([path]);
      }),
    )
  ).flat();
}

async function waitForWeb(endpoint: string, child: ChildProcess): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Next exited with code ${child.exitCode}`);
    try {
      const response = await fetch(endpoint);
      if (response.status < 500) return;
    } catch {
      // The production server may still be starting.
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

async function command(
  cwd: string,
  arguments_: readonly string[],
  environment: Readonly<NodeJS.ProcessEnv> = process.env,
): Promise<void> {
  const pnpmScript = process.env.npm_execpath;
  if (pnpmScript === undefined) throw new Error('pnpm executable path is unavailable');
  await new Promise<void>((resolvePromise, reject) => {
    const child = spawn(process.execPath, [pnpmScript, ...arguments_], {
      cwd,
      env: environment,
      stdio: 'inherit',
    });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`pnpm ${arguments_.join(' ')} exited with code ${String(code)}`));
    });
  });
}

async function staticAudit(webRoot: string): Promise<void> {
  const sourceFiles = (await walk(resolve(webRoot, 'src'))).filter((path) =>
    ['.ts', '.tsx'].includes(extname(path)),
  );
  const source = (await Promise.all(sourceFiles.map((path) => readFile(path, 'utf8')))).join('\n');
  assert.doesNotMatch(source, /tabIndex\s*=\s*\{\s*[1-9]\d*\s*\}/, 'Positive tabIndex found');

  const paths = [
    'src/components/shared/app-shell.tsx',
    'src/components/shared/map-chunk-boundary.tsx',
    'src/components/shared/viewport-shell.tsx',
    'src/components/status/status-badge.tsx',
    'src/components/ui/dialog.tsx',
    'src/components/ui/alert-dialog.tsx',
    'src/components/ui/sheet.tsx',
    'src/features/admin/components/admin-ui.tsx',
    'src/features/admin/components/admin-drone-model-form.tsx',
    'src/features/admin/components/admin-restricted-zone-form.tsx',
    'src/features/admin/components/admin-safety-rule-form.tsx',
    'src/features/drones/components/drone-management-page.tsx',
    'src/features/flight-logs/components/flight-log-list-page.tsx',
    'src/features/flight-plans/components/flight-plan-report-page.tsx',
    'src/features/flight-plans/components/flight-plan-wizard.tsx',
    'src/features/flight-plans/components/route-editor.tsx',
  ] as const;
  const keyFiles = Object.fromEntries(
    await Promise.all(
      paths.map(async (path) => [path, await readFile(resolve(webRoot, path), 'utf8')] as const),
    ),
  );

  for (const form of [
    keyFiles['src/features/admin/components/admin-drone-model-form.tsx'],
    keyFiles['src/features/admin/components/admin-restricted-zone-form.tsx'],
    keyFiles['src/features/drones/components/drone-management-page.tsx'],
    keyFiles['src/features/flight-logs/components/flight-log-list-page.tsx'],
    keyFiles['src/features/flight-plans/components/flight-plan-wizard.tsx'],
  ]) {
    assert.match(form, /<label|htmlFor=/, 'Key form is missing a programmatic label');
    assert.match(form, /aria-invalid/, 'Key form is missing invalid-state semantics');
    assert.match(form, /aria-describedby/, 'Key form is missing error/help association');
  }
  assert.match(keyFiles['src/features/admin/components/admin-ui.tsx'], /SemanticStatusBadge/);
  assert.match(keyFiles['src/components/status/status-badge.tsx'], /presentation\.label/);
  assert.match(keyFiles['src/components/status/status-badge.tsx'], /aria-hidden="true"/);
  assert.doesNotMatch(keyFiles['src/components/status/status-badge.tsx'], /role="status"/);
  assert.match(keyFiles['src/components/ui/dialog.tsx'], /DialogPrimitive\.Portal/);
  assert.match(keyFiles['src/components/ui/alert-dialog.tsx'], /AlertDialogPrimitive\.Portal/);
  assert.match(keyFiles['src/components/ui/sheet.tsx'], /DialogPrimitive\.Portal/);
  assert.match(keyFiles['src/components/shared/app-shell.tsx'], /SheetContent/);
  assert.match(
    keyFiles['src/features/flight-plans/components/route-editor.tsx'],
    /Di chuyển điểm hành trình/,
  );
  assert.match(keyFiles['src/features/flight-plans/components/route-editor.tsx'], /min-h-11/);
  assert.match(
    keyFiles['src/features/flight-plans/components/flight-plan-wizard.tsx'],
    /ValidationSummary/,
  );
  assert.match(
    keyFiles['src/features/flight-plans/components/flight-plan-report-page.tsx'],
    /md:hidden/,
  );
  assert.match(
    keyFiles['src/features/flight-plans/components/flight-plan-report-page.tsx'],
    /hidden md:block/,
  );
  assert.doesNotMatch(
    keyFiles['src/features/flight-plans/components/flight-plan-report-page.tsx'],
    /overflow-x-auto/,
  );
  assert.match(
    keyFiles['src/components/shared/map-chunk-boundary.tsx'],
    /Tiếp tục bằng trình chỉnh sửa tọa độ/,
  );
  assert.doesNotMatch(
    keyFiles['src/components/shared/map-chunk-boundary.tsx'],
    /window\.location\.reload/,
  );
  assert.match(keyFiles['src/components/shared/viewport-shell.tsx'], /h-screen overflow-hidden/);
}

async function productionSmoke(
  webRoot: string,
  environment: Readonly<NodeJS.ProcessEnv>,
): Promise<void> {
  const port = await freePort();
  const nextBinary = resolve(webRoot, 'node_modules/next/dist/bin/next');
  let child: ChildProcess | undefined;
  let output = '';
  try {
    child = spawn(
      process.execPath,
      [nextBinary, 'start', webRoot, '--hostname', '127.0.0.1', '--port', String(port)],
      { env: { ...environment, NODE_ENV: 'production' }, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const collect = (chunk: Buffer): void => {
      output = `${output}${chunk.toString()}`.slice(-20_000);
    };
    child.stdout?.on('data', collect);
    child.stderr?.on('data', collect);
    const endpoint = `http://127.0.0.1:${port}`;
    await waitForWeb(`${endpoint}/login`, child);
    for (const path of [
      '/login',
      '/dashboard',
      '/flight-plans/new',
      '/flight-plans/m14-planner-fixture',
      '/flight-plans/m14-planner-fixture/report',
    ]) {
      const response = await fetch(`${endpoint}${path}`, { redirect: 'manual' });
      assert.ok(response.status >= 200 && response.status < 400, `${path}: ${response.status}`);
    }
    assert.doesNotMatch(output, /Unhandled|TypeError:|ReferenceError:/);
  } finally {
    await stop(child);
  }
}

async function run(): Promise<void> {
  const repositoryRoot = resolve(process.cwd(), '../..');
  const webRoot = resolve(process.cwd(), '../web');
  const distDirectory = '.next-m14-accessibility';
  const environment = { ...process.env, SKYROUTE_NEXT_DIST_DIR: distDirectory };
  const nextEnvironmentPath = resolve(webRoot, 'next-env.d.ts');
  const originalNextEnvironment = await readFile(nextEnvironmentPath, 'utf8');
  try {
    await command(repositoryRoot, ['--filter', '@skyroute/api', 'build']);
    await command(repositoryRoot, ['--filter', '@skyroute/web', 'build'], environment);
    await command(repositoryRoot, [
      '--filter',
      '@skyroute/web',
      'exec',
      'vitest',
      'run',
      '--config',
      'test/vitest.config.ts',
      'test/m14-accessibility-planner.spec.tsx',
      'test/flight-plan-wizard.spec.tsx',
      'test/route-editor.spec.tsx',
      'test/map-lazy-boundaries.spec.tsx',
      'test/app-shell.spec.tsx',
      'test/admin-shell.spec.tsx',
    ]);
    await staticAudit(webRoot);
    await productionSmoke(webRoot, environment);
  } finally {
    await writeFile(nextEnvironmentPath, originalNextEnvironment, 'utf8');
    await rm(resolve(webRoot, distDirectory), {
      force: true,
      maxRetries: 10,
      recursive: true,
      retryDelay: 250,
    });
  }
}

run()
  .then(() => process.stdout.write('M14 accessibility and Flight Planner verification passed.\n'))
  .catch((error: unknown) => {
    process.stderr.write(`${String(error)}\n`);
    process.exitCode = 1;
  });
