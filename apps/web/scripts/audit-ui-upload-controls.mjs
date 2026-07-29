import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, relative, resolve } from 'node:path';

const webRoot = resolve(import.meta.dirname, '..');
const sourceRoot = resolve(webRoot, 'src');
const sharedPickerPath = 'components/shared/file-upload-button.tsx';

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
let nativeFileInputCount = 0;
for (const file of filesIn(sourceRoot)) {
  const path = relative(sourceRoot, file).replaceAll('\\', '/');
  const source = readFileSync(file, 'utf8');
  const report = (reason) => violations.push(`${path}: ${reason}`);
  const fileInputs = source.match(/<input\b[\s\S]{0,700}?\btype=["']file["']/g) ?? [];

  nativeFileInputCount += fileInputs.length;
  if (fileInputs.length > 0 && path !== sharedPickerPath)
    report('declares a native file input outside the shared picker');
  if (path !== sharedPickerPath && /\b(?:dropzone|onDrop)\b/i.test(source))
    report('implements a custom dropzone outside the shared upload foundation');
  if (
    /label=["'](?:Upload|Import|Browse|Choose file)["']|>\s*(?:Upload|Import|Browse|Choose file)\s*</i.test(
      source,
    )
  )
    report('contains an English upload label in the Vietnamese UI');
}

const sharedPicker = readFileSync(resolve(sourceRoot, sharedPickerPath), 'utf8');
if (nativeFileInputCount !== 1)
  violations.push(
    `expected exactly one native file input in source, found ${nativeFileInputCount}`,
  );
if (!sharedPicker.includes('<label') || !sharedPicker.includes('htmlFor={inputId}'))
  violations.push(`${sharedPickerPath}: native input is not connected to a visible label`);
if (!sharedPicker.includes('min-h-11'))
  violations.push(`${sharedPickerPath}: trigger does not enforce the 44px touch target token`);
if (!sharedPicker.includes("event.currentTarget.value = ''"))
  violations.push(`${sharedPickerPath}: input is not reset for selecting the same file again`);
if (/className=["'][^"']*\bhidden\b|display:\s*none/.test(sharedPicker))
  violations.push(`${sharedPickerPath}: native input uses an inaccessible hiding technique`);

const requiredConsumers = [
  'features/flight-logs/components/flight-log-list-page.tsx',
  'features/admin/components/admin-restricted-zones-page.tsx',
];
for (const path of requiredConsumers) {
  const source = readFileSync(resolve(sourceRoot, path), 'utf8');
  if (!source.includes('FileUploadButton') || !source.includes('SelectedFileSummary'))
    violations.push(`${path}: does not use both shared upload controls`);
}

if (violations.length > 0) {
  throw new Error(`UI upload control violations:\n${violations.join('\n')}`);
}

console.log(
  `UI upload control audit passed (${filesIn(sourceRoot).length} source files, ${nativeFileInputCount} shared native file input, ${requiredConsumers.length} feature consumers).`,
);
