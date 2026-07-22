import { createHash } from 'node:crypto';

type CanonicalJsonPrimitive = boolean | null | number | string;
export type CanonicalJsonValue =
  CanonicalJsonObject | CanonicalJsonPrimitive | readonly CanonicalJsonValue[];

interface CanonicalJsonObject {
  readonly [key: string]: CanonicalJsonValue | undefined;
}

function isRecord(value: CanonicalJsonValue): value is CanonicalJsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isArray(value: CanonicalJsonValue): value is readonly CanonicalJsonValue[] {
  return Array.isArray(value);
}

function serializeNumber(value: number): string {
  if (!Number.isFinite(value)) {
    throw new Error('Canonical JSON does not support non-finite numbers');
  }

  return JSON.stringify(Object.is(value, -0) ? 0 : value);
}

/** Serializes JSON with sorted object keys, preserved array order, and normalized numeric zero. */
export function canonicalJson(value: CanonicalJsonValue): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }

  if (typeof value === 'number') return serializeNumber(value);

  if (isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }

  if (isRecord(value)) {
    return `{${Object.keys(value)
      .toSorted()
      .flatMap((key) => {
        const item = value[key];

        return item === undefined ? [] : [`${JSON.stringify(key)}:${canonicalJson(item)}`];
      })
      .join(',')}}`;
  }

  throw new Error('Canonical JSON supports only JSON values');
}

export function sha256CanonicalJson(value: CanonicalJsonValue): string {
  return createHash('sha256').update(canonicalJson(value)).digest('hex');
}
