import { describe, expect, it } from 'vitest';

import { getStatusLabel } from '@web/content/vi/common';
import { formatUiDateTime, formatUiNumber, UI_LOCALE } from '@web/lib/date-time';

describe('Vietnamese UI presentation', () => {
  it('translates stable status values without changing their API values', () => {
    const apiValues = ['ACTIVE', 'SCAN_FAILED', 'READY'] as const;

    expect(apiValues).toEqual(['ACTIVE', 'SCAN_FAILED', 'READY']);
    expect(apiValues.map(getStatusLabel)).toEqual([
      'Đang hoạt động',
      'Quét bảo mật thất bại',
      'Sẵn sàng',
    ]);
  });

  it('formats dates and numbers with the shared vi-VN locale', () => {
    expect(UI_LOCALE).toBe('vi-VN');
    expect(formatUiNumber(1234)).toBe(new Intl.NumberFormat('vi-VN').format(1234));
    expect(formatUiDateTime(new Date('2026-07-27T00:00:00.000Z'))).toBe(
      new Intl.DateTimeFormat('vi-VN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date('2026-07-27T00:00:00.000Z')),
    );
  });

  it('uses a Vietnamese fallback for invalid or missing dates', () => {
    expect(formatUiDateTime(null)).toBe('Không có dữ liệu');
    expect(formatUiDateTime('not-a-date')).toBe('Không có dữ liệu');
  });
});
