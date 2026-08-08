import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, relative, resolve } from 'node:path';

const webRoot = resolve(import.meta.dirname, '..');
const sourceRoot = resolve(webRoot, 'src');

function filesIn(directory) {
  return readdirSync(directory).flatMap((entry) => {
    const path = resolve(directory, entry);
    return statSync(path).isDirectory()
      ? filesIn(path)
      : ['.ts', '.tsx'].includes(extname(path))
        ? [path]
        : [];
  });
}

const allowedLocalBadgeDefinitions = new Map([
  [
    'components/status/status-badge.tsx',
    'shared semantic component owns status layout and token classes',
  ],
  [
    'features/admin/components/admin-ui.tsx',
    'compatibility wrapper delegates legacy Admin call sites to the shared component',
  ],
]);
const allowedHardcodedColors = new Map([
  ['app/page.tsx', 'landing-page brand text is not a status'],
  ['features/admin/components/admin-audit-detail-page.tsx', 'redaction notice is a warning panel'],
  [
    'features/admin/components/admin-restricted-zone-form.tsx',
    'geometry validation confirmation is form feedback, not a record status badge',
  ],
]);
const violations = [];
const sourceFiles = filesIn(sourceRoot);

for (const file of sourceFiles) {
  const path = relative(sourceRoot, file).replaceAll('\\', '/');
  const source = readFileSync(file, 'utf8');
  const report = (reason) => violations.push(`${path}: ${reason}`);

  if (/function\s+StatusBadge\s*\(/.test(source) && !allowedLocalBadgeDefinitions.has(path))
    report('defines a local StatusBadge instead of using the shared semantic component');
  if (
    /(?:bg|border|text)-(?:emerald|green|red|rose|amber|yellow|blue|sky)-(?:50|100|200|500|700|900)/.test(
      source,
    ) &&
    !allowedHardcodedColors.has(path)
  )
    report('contains a hardcoded semantic status color outside the documented allowlist');
  if (/rounded-full[^'"\n]*(?:size-[1-4]|h-[1-4]\s+w-[1-4])[^'"\n]*bg-/.test(source))
    report('contains a colored-dot status indicator without guaranteed visible text');
  if (
    /\{(?:zone\.restrictionType|item\.result|alert\.severity|alert\.state|log\.quality\.status|log\.sourceType|metric\.status|provider\.freshnessStatus)\}/.test(
      source,
    )
  )
    report('renders a targeted raw status enum directly');
}

const requiredFiles = [
  'components/status/access-status-presentations.ts',
  'components/status/status-badge.tsx',
  'components/status/status-presentation.ts',
  'components/status/airspace-status-presentations.ts',
  'components/status/data-status-presentations.ts',
  'components/status/severity-presentations.ts',
  'features/admin/status/admin-status-presentations.ts',
  'features/dashboard/status-presentations.ts',
  'features/flight-logs/status-presentations.ts',
  'features/flight-plans/status-presentations.ts',
];
for (const path of requiredFiles) {
  const source = readFileSync(resolve(sourceRoot, path), 'utf8');
  if (!source.includes('variant')) violations.push(`${path}: has no semantic variant mapping`);
}

const globalCss = readFileSync(resolve(sourceRoot, 'app/globals.css'), 'utf8');
for (const variant of [
  'neutral',
  'info',
  'success',
  'warning',
  'danger',
  'critical',
  'progress',
  'inactive',
]) {
  for (const token of ['background', 'border', 'foreground']) {
    const marker = `--status-${variant}-${token}:`;
    if (globalCss.split(marker).length !== 3)
      violations.push(`app/globals.css: expected light and dark definitions for ${marker}`);
  }
}

const presentationSource = requiredFiles
  .filter((path) => path.includes('presentations'))
  .map((path) => readFileSync(resolve(sourceRoot, path), 'utf8'))
  .join('\n');
for (const status of ['BLOCKED', 'BLOCKING', 'CRITICAL', 'DOWN', 'INFECTED', 'PROHIBITED']) {
  const match = presentationSource.match(new RegExp(`${status}:[^}]+variant: '([^']+)'`));
  if (match !== null && match[1] === 'success')
    violations.push(`${status} must never use the success variant`);
}
for (const status of ['ARCHIVED', 'CANCELLED', 'LEGACY_TRUSTED']) {
  const matches = [
    ...presentationSource.matchAll(new RegExp(`${status}:[^}]+variant: '([^']+)'`, 'g')),
  ];
  if (matches.some((match) => match[1] === 'danger'))
    violations.push(`${status} must not use danger for normal inactivity`);
}

const requiredConsumers = [
  'features/admin/components/admin-provider-status-page.tsx',
  'features/admin/components/admin-restricted-zones-page.tsx',
  'features/dashboard/components/dashboard-page.tsx',
  'features/flight-logs/components/flight-logs-list.tsx',
  'features/flight-logs/components/flight-log-detail-sections.tsx',
  'features/flight-plans/components/flight-plan-list-page.tsx',
  'features/flight-plans/components/route-map.tsx',
];
for (const path of requiredConsumers) {
  const source = readFileSync(resolve(sourceRoot, path), 'utf8');
  if (!source.includes('StatusBadge') || !source.includes('Presentation'))
    violations.push(`${path}: is not wired to the shared badge and a domain presentation mapper`);
}

if (violations.length > 0) throw new Error(`UI status badge violations:\n${violations.join('\n')}`);

console.log(
  `UI status badge audit passed (${sourceFiles.length} source files, ${requiredFiles.length} presentation files, ${requiredConsumers.length} representative consumers, ${allowedHardcodedColors.size} documented color exceptions).`,
);
