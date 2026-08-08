import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, relative, resolve } from 'node:path';

const webRoot = resolve(import.meta.dirname, '..');
const sourceRoot = resolve(webRoot, 'src');

function sourceFiles(directory) {
  return readdirSync(directory).flatMap((entry) => {
    const path = resolve(directory, entry);
    return statSync(path).isDirectory()
      ? sourceFiles(path)
      : ['.ts', '.tsx'].includes(extname(path))
        ? [path]
        : [];
  });
}

const violations = [];
const files = sourceFiles(sourceRoot);
const forbiddenPatterns = [
  [/(?:border|bg|ring|text)-red-\d{2,3}/, 'uses a raw red utility instead of a semantic token'],
  [/toast\.error\s*\(/, 'uses an error toast where inline or form-level presentation is required'],
  [/setTimeout\s*\([\s\S]{0,240}(?:focus|scrollIntoView)/, 'uses a timeout for validation focus'],
];

for (const file of files) {
  const source = readFileSync(file, 'utf8');
  for (const [pattern, reason] of forbiddenPatterns) {
    if (pattern.test(source)) {
      violations.push(`${relative(sourceRoot, file).replaceAll('\\', '/')}: ${reason}`);
    }
  }
}

const requiredMarkers = new Map([
  [
    'components/ui/form-controls.tsx',
    ['aria-invalid:border-destructive', 'focus-visible:ring-2', 'disabled:opacity-60'],
  ],
  [
    'components/shared/form-validation.tsx',
    [
      'FormErrorSummary',
      'FieldErrorMessage',
      'FormLevelError',
      "'aria-describedby'",
      "'aria-invalid'",
      'scrollIntoView',
    ],
  ],
  ['components/ui/file-dropzone.tsx', ['aria-invalid', 'border-destructive']],
  [
    'features/flight-plans/components/flight-plan-wizard.tsx',
    ['FormErrorSummary', 'useFlightPlanWizardNavigation', 'validationErrors'],
  ],
  [
    'features/flight-plans/components/flight-plan-wizard-validation.ts',
    ['collectFlightPlanWizardIssues', 'itemLabel', 'targetId'],
  ],
  [
    'features/flight-plans/components/use-flight-plan-wizard-navigation.ts',
    ['getFirstInvalidFlightPlanFieldId', 'handleInvalidFinalSave', 'requestAnimationFrame'],
  ],
  [
    'features/flight-logs/components/flight-log-manual-form.tsx',
    ['FormErrorSummary', 'FormField', 'shouldFocus'],
  ],
  [
    'features/flight-logs/components/flight-log-upload-form.tsx',
    ['FormErrorSummary', 'FormField', 'focusFirstInvalidField'],
  ],
  [
    'features/admin/components/admin-restricted-zone-form.tsx',
    ['FormErrorSummary', 'FormField', 'getAdminFieldError'],
  ],
  [
    'features/admin/components/admin-drone-model-form.tsx',
    ['FormErrorSummary', 'FormField', 'getAdminFieldError'],
  ],
  [
    'features/admin/components/admin-safety-rule-form.tsx',
    ['ValidationSummary', 'focusSafetyRulePath', 'fieldIssues'],
  ],
]);

for (const [path, markers] of requiredMarkers) {
  const source = readFileSync(resolve(sourceRoot, path), 'utf8');
  for (const marker of markers) {
    if (!source.includes(marker)) violations.push(`${path}: missing ${marker}`);
  }
}

if (violations.length > 0) {
  throw new Error(`Form validation UI violations:\n${violations.join('\n')}`);
}

console.log(
  `Form validation UI audit passed (${files.length} source files, ${forbiddenPatterns.length} guarded patterns, ${requiredMarkers.size} required consumers).`,
);
