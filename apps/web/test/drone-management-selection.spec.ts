import { describe, expect, it } from 'vitest';

import { resolveSelectedDroneId } from '@web/features/drones/hooks/use-drone-management-selection';

describe('resolveSelectedDroneId', () => {
  const drones = [{ id: '1' }, { id: '2' }];

  it('selects the first record when no explicit selection exists', () => {
    expect(resolveSelectedDroneId(drones, null)).toBe('1');
  });

  it('preserves an explicit selection that still exists after refetch', () => {
    expect(resolveSelectedDroneId([...drones].reverse(), '2')).toBe('2');
  });

  it('falls back when the selected record disappears', () => {
    expect(resolveSelectedDroneId([{ id: '1' }], '2')).toBe('1');
  });

  it('returns null for an empty inventory', () => {
    expect(resolveSelectedDroneId([], '2')).toBeNull();
  });
});
