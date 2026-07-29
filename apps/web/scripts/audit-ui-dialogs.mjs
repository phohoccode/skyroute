import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, relative, resolve } from 'node:path';

const webRoot = resolve(import.meta.dirname, '..');
const sourceRoot = resolve(webRoot, 'src');
const allowedAbsoluteOverlays = new Map([
  ['app/page.tsx', 'Landing media contrast overlay; not interactive and not a modal.'],
  [
    'components/shared/file-upload-button.tsx',
    'Accessible native file input covers its visible label trigger; not a modal overlay.',
  ],
  [
    'features/flight-plans/components/route-map.tsx',
    'Map canvas and map-local loading states; neither has dialog semantics.',
  ],
]);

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

const violations = [];
for (const file of filesIn(sourceRoot)) {
  const path = relative(sourceRoot, file).replaceAll('\\', '/');
  const source = readFileSync(file, 'utf8');
  const isSharedUi = path.startsWith('components/ui/');
  const report = (reason) => violations.push(`${path}: ${reason}`);

  if (!isSharedUi && /@radix-ui\/react-(?:alert-)?dialog/.test(source))
    report('imports a Radix dialog primitive outside shared UI');
  if (/window\.(?:confirm|alert|prompt)\s*\(/.test(source)) report('uses a browser-native modal');
  if (/role=["'](?:dialog|alertdialog)["']|aria-modal=/.test(source))
    report('implements custom dialog semantics');
  if (/\bfixed inset-0\b/.test(source) && !isSharedUi)
    report('implements a fixed full-screen overlay outside shared UI');
  if (/\babsolute inset-0\b/.test(source) && !allowedAbsoluteOverlays.has(path))
    report('uses absolute inset-0 outside the documented non-modal allowlist');
  if (/tabIndex=\{[1-9]/.test(source)) report('uses a positive tabIndex');
  if (/z-\[(?:[1-9]\d{2,}|999)/.test(source)) report('uses an extreme arbitrary z-index');
  if (/transition-all/.test(source)) report('uses transition-all');
}

if (violations.length > 0) {
  throw new Error(`UI dialog architecture violations:\n${violations.join('\n')}`);
}

console.log(
  `UI dialog architecture audit passed (${filesIn(sourceRoot).length} source files, ${allowedAbsoluteOverlays.size} documented non-modal exceptions).`,
);
