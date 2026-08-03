import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { AdminSafetyFindingCatalogItem } from '@web/features/admin/api/admin-api';
import { SafetyFindingCodeSelector } from '@web/features/admin/components/safety-finding-code-selector';

const items: readonly AdminSafetyFindingCatalogItem[] = [
  {
    blocksReady: false,
    category: 'WEATHER',
    code: 'WEATHER_PRECIPITATION_ADVISORY',
    defaultReasonCode: 'PRECIPITATION_ADVISORY',
    producer: 'WEATHER',
    scoringEligible: true,
    status: 'ACTIVE',
  },
  {
    blocksReady: false,
    category: 'TERRAIN',
    code: 'TERRAIN_CLEARANCE_LOW',
    defaultReasonCode: 'TERRAIN_CLEARANCE_ADVISORY',
    producer: 'TERRAIN',
    scoringEligible: true,
    status: 'DEPRECATED',
  },
  {
    blocksReady: true,
    category: 'BATTERY',
    code: 'BATTERY_RETURN_RESERVE_NOT_MET',
    defaultReasonCode: 'BATTERY_RETURN_RESERVE_BELOW_POLICY',
    producer: 'BATTERY_ESTIMATION',
    scoringEligible: false,
    status: 'ACTIVE',
  },
];

function ControlledSelector({ initial = [] }: Readonly<{ initial?: readonly string[] }>) {
  const [selected, setSelected] = useState(initial);
  return <SafetyFindingCodeSelector items={items} onChange={setSelected} selected={selected} />;
}

describe('SafetyFindingCodeSelector', () => {
  it('renders Vietnamese presentation and searches by label or technical code', () => {
    render(<ControlledSelector />);

    expect(screen.getByText('Có khả năng mưa trên lộ trình')).toBeInTheDocument();
    expect(screen.getByText('WEATHER_PRECIPITATION_ADVISORY')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Tìm mã phát hiện'), {
      target: { value: 'PRECIPITATION_ADVISORY' },
    });
    expect(screen.getByText('Có khả năng mưa trên lộ trình')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Tìm mã phát hiện'), {
      target: { value: 'không tồn tại' },
    });
    expect(screen.getByText('Không tìm thấy mã phát hiện phù hợp.')).toBeInTheDocument();
  });

  it('filters by source and does not offer blocker-only findings', () => {
    render(<ControlledSelector initial={['TERRAIN_CLEARANCE_LOW']} />);

    expect(screen.queryByText('BATTERY_RETURN_RESERVE_NOT_MET')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Lọc nguồn phát hiện'), {
      target: { value: 'TERRAIN' },
    });
    expect(screen.getAllByText('Khoảng hở địa hình thấp')).toHaveLength(2);
    expect(screen.queryByText('Có khả năng mưa trên lộ trình')).not.toBeInTheDocument();
  });

  it('selects once, removes the selected chip, and exposes accessible names', () => {
    render(<ControlledSelector />);

    const option = screen.getByRole('checkbox', { name: /Có khả năng mưa trên lộ trình/ });
    fireEvent.click(option);
    expect(option).toBeChecked();
    expect(screen.getAllByText('WEATHER_PRECIPITATION_ADVISORY')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn WEATHER_PRECIPITATION_ADVISORY' }));
    expect(option).not.toBeChecked();
    expect(screen.getByRole('group', { name: 'Mã phát hiện' })).toBeInTheDocument();
  });

  it('keeps selected deprecated and unknown legacy values without allowing a new deprecated pick', () => {
    const { rerender } = render(<ControlledSelector />);

    expect(screen.getByRole('checkbox', { name: /Khoảng hở địa hình thấp/ })).toBeDisabled();
    rerender(<ControlledSelector initial={['LEGACY_SIGNAL']} key="legacy" />);

    expect(screen.getByText('Có mã từ phiên bản cũ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bỏ chọn LEGACY_SIGNAL' })).toBeInTheDocument();
    rerender(<ControlledSelector initial={['TERRAIN_CLEARANCE_LOW']} key="deprecated" />);
    expect(screen.getByText(/Không còn dùng/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Khoảng hở địa hình thấp/ })).toBeChecked();
  });

  it('renders loading, empty and retryable error states', () => {
    const retry = vi.fn();
    const { rerender } = render(
      <SafetyFindingCodeSelector items={[]} loading onChange={vi.fn()} selected={[]} />,
    );
    expect(screen.getByText('Đang tải danh mục phát hiện...')).toBeInTheDocument();

    rerender(<SafetyFindingCodeSelector items={[]} onChange={vi.fn()} selected={[]} />);
    expect(
      screen.getByText('Hệ thống chưa đăng ký phát hiện nào cho bộ đánh giá này.'),
    ).toBeInTheDocument();

    rerender(
      <SafetyFindingCodeSelector error items={[]} onChange={vi.fn()} retry={retry} selected={[]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
