import { describe, expect, it } from 'vitest';

import {
  AuditSnapshotInvalidError,
  AuditSnapshotTooLargeError,
  createAuditSnapshot,
  summarizeGeometry,
} from '../src/modules/audit/audit-snapshot.factory';

describe('audit snapshots', () => {
  it('normalizes allowlisted values deterministically without serializing entity instances', () => {
    expect(
      createAuditSnapshot({ z: new Date('2030-01-02T03:04:05.000Z'), a: { retained: true } }),
    ).toEqual({
      version: 1,
      fields: { a: { retained: true }, z: '2030-01-02T03:04:05.000Z' },
    });
  });

  it('rejects sensitive keys instead of persisting a redacted guess', () => {
    expect(() => createAuditSnapshot({ passwordHash: 'never-store-this' })).toThrow(
      AuditSnapshotInvalidError,
    );
    expect(() => createAuditSnapshot({ nested: { authorization: 'Bearer token' } })).toThrow(
      AuditSnapshotInvalidError,
    );
  });

  it('enforces a bounded snapshot payload and summarizes geometry', () => {
    expect(() => createAuditSnapshot({ value: 'x'.repeat(64 * 1024) })).toThrow(
      AuditSnapshotTooLargeError,
    );
    const summary = summarizeGeometry({ type: 'Polygon', coordinates: [[106.7, 10.7]] });
    expect(summary.fields.geometry).toMatchObject({ type: 'Polygon' });
    expect(JSON.stringify(summary)).not.toContain('106.7');
  });
});
