import { describe, expect, it } from 'vitest';

import { createAuditDiff, redactAuditValue } from '@api/modules/audit/audit-read-safety';

describe('audit read safety', () => {
  it('redacts nested secret keys, arrays, credentials and token-like values case-insensitively', () => {
    const paths: string[] = [];
    const safe = redactAuditValue(
      {
        PASSWORDHash: 'hash-value',
        nested: [
          { authorization: 'Bearer hidden' },
          { connection_string: 'mysql://root:secret@database/skyroute' },
        ],
        publicValue: 'visible',
        suspiciousValue: 'eyJhbGciOiJIUzI1NiJ9.payload.signature',
      },
      (path) => paths.push(path),
    );

    expect(safe).toEqual({
      PASSWORDHash: '[REDACTED]',
      nested: [{ authorization: '[REDACTED]' }, { connection_string: '[REDACTED]' }],
      publicValue: 'visible',
      suspiciousValue: '[REDACTED]',
    });
    expect(paths).toEqual([
      'PASSWORDHash',
      'nested[0].authorization',
      'nested[1].connection_string',
      'suspiciousValue',
    ]);
  });

  it('creates deterministic nested added, removed and changed items including array entries', () => {
    const before = { fields: { status: 'ACTIVE', removed: true, rules: ['A', 'B'] } };
    const after = { fields: { status: 'LOCKED', added: 2, rules: ['A', 'C', 'D'] } };

    expect(createAuditDiff(before, after)).toEqual([
      expect.objectContaining({ path: 'fields.added', changeType: 'ADDED' }),
      expect.objectContaining({ path: 'fields.removed', changeType: 'REMOVED' }),
      expect.objectContaining({ path: 'fields.rules[1]', changeType: 'CHANGED' }),
      expect.objectContaining({ path: 'fields.rules[2]', changeType: 'ADDED' }),
      expect.objectContaining({
        path: 'fields.status',
        before: 'ACTIVE',
        after: 'LOCKED',
        changeType: 'CHANGED',
      }),
    ]);
  });
});
