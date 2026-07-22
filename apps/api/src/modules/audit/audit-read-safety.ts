const REDACTED = '[REDACTED]';
const ABSENT = '[ABSENT]';
const sensitiveKeyPattern =
  /(password|passwd|passwordhash|token|authorization|cookie|secret|privatekey|clientsecret|accesskey|apikey|databaseurl|connectionstring|credential)/i;
const sensitiveValuePatterns = [
  /^Bearer\s+/i,
  /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /^(?:mysql|mysql2|postgres|postgresql|redis|rediss):\/\//i,
  /^[a-z][a-z0-9+.-]*:\/\/[^\s/:]+:[^\s@]+@/i,
];

export type SafeJson =
  null | boolean | number | string | readonly SafeJson[] | Readonly<{ [key: string]: SafeJson }>;

export type AuditDiffItem = Readonly<{
  after: SafeJson;
  before: SafeJson;
  changeType: 'ADDED' | 'CHANGED' | 'REMOVED';
  displayLabel: string;
  path: string;
  redacted: boolean;
}>;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function looksSensitive(value: string): boolean {
  return sensitiveValuePatterns.some((pattern) => pattern.test(value.trim()));
}

export function redactAuditValue(
  value: unknown,
  onRedaction?: (path: string) => void,
  path = '$',
): SafeJson {
  if (value === null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') {
    if (looksSensitive(value)) {
      onRedaction?.(path);
      return REDACTED;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item, index) => redactAuditValue(item, onRedaction, `${path}[${index}]`));
  }
  if (!isRecord(value)) return '[UNSUPPORTED]';

  const output: Record<string, SafeJson> = {};
  for (const key of Object.keys(value).sort()) {
    const childPath = path === '$' ? key : `${path}.${key}`;
    if (sensitiveKeyPattern.test(key.replaceAll('_', ''))) {
      output[key] = REDACTED;
      onRedaction?.(childPath);
    } else {
      output[key] = redactAuditValue(value[key], onRedaction, childPath);
    }
  }
  return output;
}

function labelFor(path: string): string {
  const segment =
    path
      .split('.')
      .at(-1)
      ?.replace(/\[(\d+)\]/g, ' $1') ?? path;
  return segment.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replaceAll('_', ' ');
}

function equal(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function walkDiff(
  before: unknown,
  after: unknown,
  path: string,
  beforePresent: boolean,
  afterPresent: boolean,
  output: AuditDiffItem[],
): void {
  if (!beforePresent || !afterPresent) {
    const safeBefore = beforePresent ? redactAuditValue(before) : ABSENT;
    const safeAfter = afterPresent ? redactAuditValue(after) : ABSENT;
    output.push({
      after: safeAfter,
      before: safeBefore,
      changeType: beforePresent ? 'REMOVED' : 'ADDED',
      displayLabel: labelFor(path),
      path,
      redacted: safeBefore === REDACTED || safeAfter === REDACTED,
    });
    return;
  }

  if (isRecord(before) && isRecord(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
    for (const key of keys) {
      walkDiff(
        before[key],
        after[key],
        path ? `${path}.${key}` : key,
        Object.hasOwn(before, key),
        Object.hasOwn(after, key),
        output,
      );
    }
    return;
  }

  if (Array.isArray(before) && Array.isArray(after)) {
    for (let index = 0; index < Math.max(before.length, after.length); index += 1) {
      walkDiff(
        before[index],
        after[index],
        `${path}[${index}]`,
        index < before.length,
        index < after.length,
        output,
      );
    }
    return;
  }

  if (!equal(before, after)) {
    const safeBefore = redactAuditValue(before);
    const safeAfter = redactAuditValue(after);
    output.push({
      after: safeAfter,
      before: safeBefore,
      changeType: 'CHANGED',
      displayLabel: labelFor(path),
      path,
      redacted: safeBefore === REDACTED || safeAfter === REDACTED,
    });
  }
}

export function createAuditDiff(before: unknown, after: unknown): readonly AuditDiffItem[] {
  const output: AuditDiffItem[] = [];
  walkDiff(before, after, '', before !== null, after !== null, output);
  return output;
}

export function auditJsonSize(value: unknown): number {
  return value === null ? 0 : Buffer.byteLength(JSON.stringify(value), 'utf8');
}
