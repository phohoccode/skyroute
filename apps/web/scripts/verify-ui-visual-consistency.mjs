import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const webRoot = fileURLToPath(new URL('..', import.meta.url));
const focusedTests = [
  'test/button-color-semantics.spec.tsx',
  'test/ui-visual-system.spec.tsx',
  'test/ui-dialog.spec.tsx',
  'test/status-badge.spec.tsx',
  'test/auth-page-layout.spec.tsx',
  'test/dashboard-page.spec.tsx',
  'test/drone-management-page.spec.tsx',
  'test/flight-log-pages.spec.tsx',
  'test/flight-plan-list-page.spec.tsx',
  'test/flight-plan-wizard.spec.tsx',
  'test/route-editor.spec.tsx',
  'test/admin-restricted-zone-form.spec.tsx',
];

function run(command, arguments_) {
  const result = spawnSync(command, arguments_, {
    cwd: webRoot,
    shell: process.platform === 'win32',
    stdio: 'inherit',
  });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${arguments_.join(' ')} exited with ${String(result.status)}.`);
  }
}

run('node', ['scripts/audit-ui-visual-consistency.mjs']);
run('node', ['scripts/audit-ui-button-colors.mjs']);
run('pnpm', ['exec', 'vitest', 'run', '--config', 'test/vitest.config.ts', ...focusedTests]);

console.log(`UI visual consistency verification passed (${focusedTests.length} test files).`);
