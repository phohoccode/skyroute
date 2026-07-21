import { createHash } from 'node:crypto';

const MAX_SNAPSHOT_BYTES = 64 * 1024;
const sensitiveFieldPattern =
  /(password|token|secret|api[_-]?key|access[_-]?key|private[_-]?key|credential|authorization|cookie)/i;

export class AuditSnapshotInvalidError extends Error {}
export class AuditSnapshotTooLargeError extends Error {}

type AuditValue =
  null | boolean | number | string | readonly AuditValue[] | { readonly [key: string]: AuditValue };

export type AuditSnapshot = Readonly<{ version: 1; fields: Readonly<Record<string, AuditValue>> }>;

function normalize(value: unknown, path: string): AuditValue {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new AuditSnapshotInvalidError(`Non-finite value at ${path}`);
    return value;
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime()))
      throw new AuditSnapshotInvalidError(`Invalid date at ${path}`);
    return value.toISOString();
  }
  if (Array.isArray(value)) return value.map((item, index) => normalize(item, `${path}[${index}]`));
  if (typeof value !== 'object' || value === undefined) {
    throw new AuditSnapshotInvalidError(`Unsupported value at ${path}`);
  }

  const record = value as Readonly<Record<string, unknown>>;
  const normalized: Record<string, AuditValue> = {};
  for (const key of Object.keys(record).sort()) {
    if (sensitiveFieldPattern.test(key)) {
      throw new AuditSnapshotInvalidError(`Sensitive field is not permitted: ${key}`);
    }
    const fieldValue = record[key];
    if (fieldValue !== undefined) normalized[key] = normalize(fieldValue, `${path}.${key}`);
  }
  return normalized;
}

export function createAuditSnapshot(fields: Readonly<Record<string, unknown>>): AuditSnapshot {
  const normalized = normalize(fields, 'fields');
  if (Array.isArray(normalized) || normalized === null || typeof normalized !== 'object') {
    throw new AuditSnapshotInvalidError('Audit snapshot fields must be an object');
  }
  const snapshot: AuditSnapshot = {
    version: 1,
    fields: normalized as Readonly<Record<string, AuditValue>>,
  };
  if (Buffer.byteLength(JSON.stringify(snapshot), 'utf8') > MAX_SNAPSHOT_BYTES) {
    throw new AuditSnapshotTooLargeError('Audit snapshot exceeds its size limit');
  }
  return snapshot;
}

export function summarizeGeometry(
  geometry: Readonly<{ type: string; coordinates: unknown }>,
): AuditSnapshot {
  const serialized = JSON.stringify(geometry.coordinates);
  return createAuditSnapshot({
    geometry: {
      type: geometry.type,
      coordinateBytes: Buffer.byteLength(serialized, 'utf8'),
      sha256: createHash('sha256').update(serialized).digest('hex'),
    },
  });
}
