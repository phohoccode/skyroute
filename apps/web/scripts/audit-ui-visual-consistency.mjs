import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, relative, resolve } from 'node:path';

const webRoot = resolve(import.meta.dirname, '..');
const sourceRoot = resolve(webRoot, 'src');

function filesIn(directory) {
  return readdirSync(directory).flatMap((entry) => {
    const path = resolve(directory, entry);
    return statSync(path).isDirectory()
      ? filesIn(path)
      : ['.css', '.ts', '.tsx'].includes(extname(path))
        ? [path]
        : [];
  });
}

const roundedFullAllowlist = new Map([
  [
    'features/flight-plans/components/route-calculation-panel.tsx',
    'timeline nodes are circular route-position indicators',
  ],
  [
    'features/flight-plans/components/route-map.tsx',
    'the user geolocation dot is a semantic map position marker',
  ],
  [
    'features/flight-plan-templates/components/flight-plan-template-discovery-map-canvas.tsx',
    'template centroid dots are semantic map position markers',
  ],
]);
const elevationAllowlist = new Map([
  ['components/navigation/app-top-loader.tsx', 'the loader explicitly disables package shadow'],
  ['components/ui/alert-dialog.tsx', 'modal content needs viewport elevation'],
  ['components/ui/dialog.tsx', 'modal content needs viewport elevation'],
  ['components/ui/sheet.tsx', 'mobile navigation needs viewport elevation'],
  [
    'features/admin/components/restricted-zone-map-canvas.tsx',
    'map-local validation notice needs separation from the map canvas',
  ],
  [
    'features/flight-plans/components/route-editor.tsx',
    'the non-modal inspector and its edge trigger need separation from the map canvas',
  ],
]);

const violations = [];
const sourceFiles = filesIn(sourceRoot);
let roundedFullCount = 0;
let elevationCount = 0;

for (const file of sourceFiles) {
  const path = relative(sourceRoot, file).replaceAll('\\', '/');
  const source = readFileSync(file, 'utf8');
  const report = (reason) => violations.push(`${path}: ${reason}`);

  if (/rounded-(?:lg|xl|2xl|3xl)|rounded-\[/.test(source)) {
    report('contains a large or arbitrary radius outside the zero-radius system');
  }
  if (/shadow-\[|hover:shadow/.test(source)) {
    report('contains an arbitrary or hover-only elevation');
  }
  if (/(?:border|bg|text)-\[#[0-9a-f]{3,8}\]/i.test(source)) {
    report('contains an arbitrary raw color instead of a semantic token');
  }

  const roundMatches = source.match(/\brounded-full\b/g) ?? [];
  roundedFullCount += roundMatches.length;
  if (roundMatches.length > 0 && !roundedFullAllowlist.has(path)) {
    report('uses rounded-full without a documented semantic exception');
  }

  const elevationMatches =
    extname(file) === '.css' ? [] : (source.match(/\bshadow(?:-(?:sm|md|lg|xl|2xl))?\b/g) ?? []);
  elevationCount += elevationMatches.length;
  if (elevationMatches.length > 0 && !elevationAllowlist.has(path)) {
    report('uses elevation outside the documented overlay allowlist');
  }
}

const globals = readFileSync(resolve(sourceRoot, 'app/globals.css'), 'utf8');
for (const token of [
  '--radius: 0rem',
  '--radius-sm: 0rem',
  '--radius-md: 0rem',
  '--radius-lg: 0rem',
  '--radius-xl: 0rem',
  '.maplibregl-ctrl-group',
  'border-radius: 0',
]) {
  if (!globals.includes(token)) violations.push(`app/globals.css: missing ${token}`);
}

for (const [path, marker] of [
  ['components/status/status-badge.tsx', 'rounded-none'],
  ['components/ui/alert-dialog.tsx', 'rounded-none'],
  ['components/ui/button.tsx', 'rounded-none'],
  ['components/ui/card.tsx', 'rounded-none'],
  ['components/ui/dialog.tsx', 'rounded-none'],
  ['components/ui/form-controls.tsx', 'rounded-none'],
  ['components/ui/sheet.tsx', 'rounded-none'],
]) {
  if (!readFileSync(resolve(sourceRoot, path), 'utf8').includes(marker)) {
    violations.push(`${path}: missing ${marker}`);
  }
}

if (violations.length > 0) {
  throw new Error(`UI visual consistency violations:\n${violations.join('\n')}`);
}

console.log(
  `UI visual consistency audit passed (${sourceFiles.length} source files, ${roundedFullCount} semantic round markers, ${elevationCount} documented elevation usages).`,
);
