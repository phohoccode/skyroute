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

const violations = [];
const sourceFiles = filesIn(sourceRoot);
let actionCount = 0;
let sharedButtonCount = 0;
let buttonStyleCallCount = 0;

for (const file of sourceFiles) {
  const path = relative(sourceRoot, file).replaceAll('\\', '/');
  const source = readFileSync(file, 'utf8');
  const report = (reason) => violations.push(`${path}: ${reason}`);

  for (const match of source.matchAll(/<(?:Link|a|button)\b[\s\S]*?>/g)) {
    const action = match[0];
    actionCount += 1;
    const isSelectedControl = /aria-(?:current|pressed)=/.test(action);
    const isSkipLink = path === 'components/shared/viewport-shell.tsx';
    const isInverseLandingAction = path === 'features/landing/components/landing-actions.tsx';
    if (
      /(?:bg|border|text)-(?:amber|blue|green|orange|red|yellow)-\d{2,3}/.test(action) &&
      !isInverseLandingAction
    ) {
      report('hardcodes a raw hue utility on an action instead of using a semantic token');
    }
    if (
      /bg-(?:destructive|primary|success|warning)\b/.test(action) &&
      !isSelectedControl &&
      !isSkipLink
    ) {
      report('hardcodes a semantic action background instead of using buttonStyles');
    }
  }

  sharedButtonCount += source.match(/<Button\b/g)?.length ?? 0;
  buttonStyleCallCount += source.match(/buttonStyles\(/g)?.length ?? 0;

  if (/actionLabel[\s\S]{0,300}Lưu trữ[\s\S]{0,500}intent="destructive"/.test(source)) {
    report('uses destructive intent for an archive action');
  }

  for (const match of source.matchAll(/<button\b[\s\S]*?<\/button>/g)) {
    const button = match[0];
    if (/Lưu trữ/.test(button) && /destructive|text-destructive/.test(button)) {
      report('styles a recoverable archive trigger as destructive');
    }
  }
}

const buttonSource = readFileSync(resolve(sourceRoot, 'components/ui/button.tsx'), 'utf8');
for (const marker of [
  "'caution'",
  "'destructive'",
  "'ghost'",
  "'link'",
  "'outline'",
  "'primary'",
  "'secondary'",
  'border-caution-border',
  'focus-visible:ring-2',
  'disabled:opacity-60',
]) {
  if (!buttonSource.includes(marker))
    violations.push(`components/ui/button.tsx: missing ${marker}`);
}

const globalStyles = readFileSync(resolve(sourceRoot, 'app/globals.css'), 'utf8');
for (const marker of [
  '--caution:',
  '--caution-border:',
  '--caution-foreground:',
  '--caution-hover:',
]) {
  if (!globalStyles.includes(marker)) violations.push(`app/globals.css: missing ${marker}`);
}

const geometryToolbar = readFileSync(
  resolve(sourceRoot, 'features/admin/components/geometry-editor/geometry-editor-toolbar.tsx'),
  'utf8',
);
const routeEditor = readFileSync(
  resolve(sourceRoot, 'features/flight-plans/components/route-editor.tsx'),
  'utf8',
);
if (!geometryToolbar.includes('aria-pressed') || !geometryToolbar.includes('bg-accent')) {
  violations.push('geometry editor: active map modes must expose aria-pressed and accent styling');
}
if (!routeEditor.includes('aria-pressed') || !routeEditor.includes('bg-accent')) {
  violations.push('route editor: active map modes must expose aria-pressed and accent styling');
}

if (violations.length > 0) {
  throw new Error(`UI button color violations:\n${violations.join('\n')}`);
}

console.log(
  `UI button color audit passed (${sourceFiles.length} source files, ${actionCount} actions, ${sharedButtonCount} Button consumers, ${buttonStyleCallCount} buttonStyles calls).`,
);
