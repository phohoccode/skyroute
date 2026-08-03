import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';

import type {
  RestrictedZoneGeometry,
  RestrictedZoneInput,
  RestrictedZonePreview,
} from '@web/features/admin/api/admin-api';
import { AdminRestrictedZoneForm } from '@web/features/admin/components/admin-restricted-zone-form';

const triangle: RestrictedZoneGeometry = {
  type: 'Polygon',
  coordinates: [
    [
      [106.68, 10.77],
      [106.72, 10.77],
      [106.7, 10.81],
      [106.68, 10.77],
    ],
  ],
};

vi.mock('@web/features/admin/components/restricted-zone-map-editor', () => ({
  RestrictedZoneMapEditor: (props: {
    detailsPanel?: React.ReactNode;
    onChange?(geometry: RestrictedZoneGeometry): void;
    onValidationChange?(valid: boolean): void;
  }) => (
    <div>
      {props.detailsPanel}
      <button
        onClick={() => {
          props.onChange?.(triangle);
          props.onValidationChange?.(true);
        }}
        type="button"
      >
        Hoàn tất hình học
      </button>
    </div>
  ),
}));

const validPreview: RestrictedZonePreview = {
  errors: [],
  normalizedGeometry: { type: 'MultiPolygon', coordinates: [triangle.coordinates] },
  overlaps: { duplicateVersion: false, exactGeometry: false, intersections: [] },
  summary: {
    areaSquareMeters: 100,
    bbox: [106.68, 10.77, 106.72, 10.81],
    centroid: [106.7, 10.79],
    geometryHash: 'a'.repeat(64),
    polygonCount: 1,
    ringCount: 1,
    srid: 4326,
    type: 'MultiPolygon',
    validatorVersion: 'm12-v1',
    vertexCount: 4,
  },
  valid: true,
  warnings: [],
};

describe('AdminRestrictedZoneForm submission boundary', () => {
  const preview = vi.fn<(input: RestrictedZoneInput) => Promise<RestrictedZonePreview>>();
  const submit = vi.fn<(input: RestrictedZoneInput) => void>();

  beforeEach(() => {
    preview.mockReset();
    preview.mockResolvedValue(validPreview);
    submit.mockReset();
  });

  const renderForm = (element: ReactElement) =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
      >
        {element}
      </QueryClientProvider>,
    );

  it('never submits when drawing completes and submits once only after explicit save', async () => {
    renderForm(<AdminRestrictedZoneForm pending={false} preview={preview} submit={submit} />);
    fireEvent.change(screen.getByLabelText('Tên'), { target: { value: 'Vùng thử nghiệm' } });
    fireEvent.change(screen.getByLabelText('Mã / định danh'), { target: { value: 'TEST-ZONE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tất hình học' }));
    expect(submit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Xem trước và kiểm tra' }));
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(1));
    const save = await screen.findByRole('button', { name: 'Tạo bản nháp' });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0]?.[0].geometry).toEqual(triangle);
  });

  it('disables all submit actions while a save is pending', () => {
    renderForm(<AdminRestrictedZoneForm pending preview={preview} submit={submit} />);
    expect(screen.getByRole('button', { name: 'Xem trước và kiểm tra' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Đang lưu...' })).toBeDisabled();
  });

  it('shows field-specific metadata errors and a summary before previewing', async () => {
    renderForm(<AdminRestrictedZoneForm pending={false} preview={preview} submit={submit} />);
    fireEvent.change(screen.getByLabelText('Độ cao sàn (mét, không bắt buộc)'), {
      target: { value: '-1001' },
    });
    fireEvent.change(screen.getByLabelText('Mô tả'), {
      target: { value: 'x'.repeat(10_001) },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tất hình học' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xem trước và kiểm tra' }));

    const floor = screen.getByLabelText('Độ cao sàn (mét, không bắt buộc)');
    await waitFor(() => expect(floor).toHaveAttribute('aria-invalid', 'true'));
    expect(floor).toHaveAttribute('aria-describedby', 'restricted-zone-altitude-floor-error');
    expect(screen.getByLabelText('Mô tả')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('heading', { name: 'Hãy kiểm tra các mục sau:' })).toBeInTheDocument();
    expect(preview).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });
});
