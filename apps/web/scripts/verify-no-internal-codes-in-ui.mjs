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

const forbiddenPatterns = [
  [/readyEligibility\.reasons\.join\(/, 'joins readiness reason codes for display'],
  [/<(?:strong|p|span)>\{(?:finding|selectedFinding)\.code\}<\//, 'renders a finding code'],
  [/`Thất bại: \$\{log\.processing\.failureCode\}`/, 'renders a processing failure code'],
  [/metricLabels\[metric\.code\]\s*\?\?\s*metric\.code/, 'falls back to a metric code'],
  [/Object\.keys\(issueCounts\)\.join\(/, 'joins CSV issue codes for display'],
  [/<option key=\{category\}>\{category\}<\/option>/, 'renders a rule category in an option'],
  [/<td[^>]*>\{rule\.(?:category|condition\.evaluator)\}<\/td>/, 'renders a rule enum'],
  [/\{entry\.code\}:\s*\{getValidationIssueMessage/, 'prefixes validation copy with a code'],
  [
    /<(?:span|p)[^>]*>\{(?:alert\.code|alert\.summary|component\.code|error\.errorCode)\}<\//,
    'renders an Operations code as primary copy',
  ],
  [
    /return\s+(?:statusLabels|batteryFactorLabels)\[[^\]]+\]\s*\?\?\s*(?:status|value)/,
    'falls back to a raw code',
  ],
];

const violations = [];
const files = sourceFiles(sourceRoot);
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  for (const [pattern, reason] of forbiddenPatterns) {
    if (pattern.test(source)) {
      violations.push(`${relative(sourceRoot, file).replaceAll('\\', '/')}: ${reason}`);
    }
  }
}

const requiredPresentationFiles = [
  'features/admin/presentation/admin-code-presentations.ts',
  'features/flight-logs/status-presentations.ts',
  'features/flight-plans/analysis-presentations.ts',
];
for (const path of requiredPresentationFiles) {
  const source = readFileSync(resolve(sourceRoot, path), 'utf8');
  if (!source.includes('chưa xác định') && !source.includes('cần được kiểm tra')) {
    violations.push(`${path}: has no safe unknown-code fallback`);
  }
}

if (violations.length > 0) {
  throw new Error(`Raw internal-code presentation violations:\n${violations.join('\n')}`);
}

console.log(
  `Internal-code presentation verification passed (${files.length} source files, ${forbiddenPatterns.length} guarded patterns, ${requiredPresentationFiles.length} presentation catalogs).`,
);
