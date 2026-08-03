import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AdminDroneModelBulkImport } from '@web/features/admin/components/admin-drone-model-bulk-import';
import { AdminDroneModelForm } from '@web/features/admin/components/admin-drone-model-form';
import { ApiClientError } from '@web/features/auth/api/api-client';
import {
  DRONE_MODEL_BULK_JSON_MAX_BYTES,
  DRONE_MODEL_BULK_JSON_SAMPLE,
  MAX_BULK_DRONE_MODEL_DRAFTS,
  parseDroneModelBulkJson,
} from '@web/features/admin/validation/drone-model-schema';

describe('Admin drone model bulk JSON parser', () => {
  it('accepts one or many items and normalizes strings with the manual-form schema', () => {
    const one = parseDroneModelBulkJson(
      JSON.stringify([{ ...DRONE_MODEL_BULK_JSON_SAMPLE[0], manufacturer: '  SkyRoute Demo  ' }]),
    );
    const many = parseDroneModelBulkJson(JSON.stringify(DRONE_MODEL_BULK_JSON_SAMPLE));

    expect(one).toEqual({
      data: [{ ...DRONE_MODEL_BULK_JSON_SAMPLE[0], manufacturer: 'SkyRoute Demo' }],
      success: true,
    });
    expect(many.success).toBe(true);
    if (many.success) expect(many.data).toHaveLength(2);
  });

  it.each([
    ['JSON sai cú pháp', '[{"manufacturer": "DJI",}]', 'JSON chưa đúng cú pháp'],
    ['object đơn', JSON.stringify(DRONE_MODEL_BULK_JSON_SAMPLE[0]), 'một mảng JSON'],
    ['mảng rỗng', '[]', 'Danh sách chưa có'],
    ['null', 'null', 'một mảng JSON'],
    ['chuỗi', '"DJI"', 'một mảng JSON'],
    ['số', '42', 'một mảng JSON'],
    ['mảng lồng', '[[]]', 'Mỗi phần tử phải là một object'],
    ['NaN', '[{"version": NaN}]', 'JSON chưa đúng cú pháp'],
    ['Infinity', '[{"version": Infinity}]', 'JSON chưa đúng cú pháp'],
  ])('rejects %s', (_name, input, expectedMessage) => {
    const result = parseDroneModelBulkJson(input);

    expect(result.success).toBe(false);
    if (!result.success)
      expect(`${result.message} ${result.details.join(' ')}`).toContain(expectedMessage);
  });

  it('reports invalid and system fields against the correct item number', () => {
    const result = parseDroneModelBulkJson(
      JSON.stringify([
        DRONE_MODEL_BULK_JSON_SAMPLE[0],
        {
          ...DRONE_MODEL_BULK_JSON_SAMPLE[1],
          manufacturer: 123,
          status: 'ACTIVE',
          weightKg: -1,
        },
      ]),
    );

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.details.join(' ')).toContain('Mẫu số 2');
    expect(result.details.join(' ')).toContain('status');
    expect(result.details.join(' ')).toContain('Nhà sản xuất');
    expect(result.details.join(' ')).toContain('Khối lượng');
  });

  it('detects duplicate versions after trim, case, and Unicode normalization', () => {
    const result = parseDroneModelBulkJson(
      JSON.stringify([
        { ...DRONE_MODEL_BULK_JSON_SAMPLE[0], manufacturer: 'DÀJI', modelName: 'Survey' },
        { ...DRONE_MODEL_BULK_JSON_SAMPLE[0], manufacturer: ' daji ', modelName: 'survey' },
      ]),
    );

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.details).toContain(
        'Mẫu số 2 trùng nhà sản xuất, tên mẫu và phiên bản với mẫu số 1.',
      );
    }
  });

  it('enforces both item-count and byte-size boundaries', () => {
    const tooMany = parseDroneModelBulkJson(
      JSON.stringify(
        Array.from({ length: MAX_BULK_DRONE_MODEL_DRAFTS + 1 }, (_, version) => ({
          ...DRONE_MODEL_BULK_JSON_SAMPLE[0],
          version: version + 1,
        })),
      ),
    );
    const tooLarge = parseDroneModelBulkJson('x'.repeat(DRONE_MODEL_BULK_JSON_MAX_BYTES + 1));

    expect(tooMany).toMatchObject({
      success: false,
      message: expect.stringContaining('tối đa 100'),
    });
    expect(tooLarge).toEqual({
      details: [],
      message: 'JSON quá dài. Hãy giữ nội dung dưới 64 KB.',
      success: false,
    });
  });
});

describe('Admin drone model manual form', () => {
  it('renders all eight fields and submits the unchanged single-model payload', async () => {
    const submit = vi.fn();
    render(<AdminDroneModelForm pending={false} submit={submit} />);

    fireEvent.change(screen.getByLabelText('Hãng sản xuất'), { target: { value: 'Autel' } });
    fireEvent.change(screen.getByLabelText('Tên mẫu drone'), { target: { value: 'Evo' } });
    expect(screen.getByLabelText('Phiên bản mẫu')).toBeInTheDocument();
    expect(screen.getByLabelText('Khối lượng (kg)')).toBeInTheDocument();
    expect(screen.getByLabelText('Tốc độ bay hành trình (m/s)')).toBeInTheDocument();
    expect(screen.getByLabelText('Tốc độ bay tối đa (m/s)')).toBeInTheDocument();
    expect(screen.getByLabelText('Khả năng chịu gió tối đa (m/s)')).toBeInTheDocument();
    expect(screen.getByLabelText('Thời gian bay tối đa (phút)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tạo bản nháp' }));

    await waitFor(() =>
      expect(submit).toHaveBeenCalledWith({
        cruiseSpeedMps: 1,
        manufacturer: 'Autel',
        maxSpeedMps: 1,
        maxWindSpeedMps: 0,
        modelName: 'Evo',
        nominalFlightMinutes: 1,
        version: 1,
        weightKg: 1,
      }),
    );
  });

  it('renders inline errors and a navigable summary without calling submit', async () => {
    const submit = vi.fn();
    render(<AdminDroneModelForm pending={false} submit={submit} />);

    fireEvent.click(screen.getByRole('button', { name: 'Tạo bản nháp' }));

    const manufacturer = screen.getByLabelText('Hãng sản xuất');
    await waitFor(() => expect(manufacturer).toHaveAttribute('aria-invalid', 'true'));
    expect(manufacturer).toHaveAttribute('aria-describedby', 'drone-model-manufacturer-error');
    expect(screen.getByRole('heading', { name: 'Hãy kiểm tra các mục sau:' })).toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();
  });

  it('maps a duplicate version response to the editable version field', async () => {
    const serverError = new ApiClientError('Raw duplicate message', {
      code: 'DRONE_MODEL_VERSION_ALREADY_EXISTS',
      correlationId: 'request-id',
      status: 409,
    });
    render(<AdminDroneModelForm pending={false} serverError={serverError} submit={vi.fn()} />);

    const version = screen.getByLabelText('Phiên bản mẫu');
    await waitFor(() => expect(version).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByText('Phiên bản mẫu drone này đã tồn tại.')).toHaveAttribute(
      'id',
      'drone-model-version-error',
    );
    expect(screen.queryByText('Raw duplicate message')).not.toBeInTheDocument();
  });
});

describe('Admin drone model bulk preview', () => {
  it('checks sample data locally, previews multiple items, and never submits on validation', async () => {
    const onValidatedItemsChange = vi.fn();
    render(
      <AdminDroneModelBulkImport
        onValidatedItemsChange={onValidatedItemsChange}
        pending={false}
        submissionError={null}
      />,
    );

    const textarea = screen.getByLabelText('Danh sách mẫu drone dạng JSON');
    expect(textarea).toHaveAccessibleDescription(/Tối đa 100 mẫu/);
    fireEvent.click(screen.getByRole('button', { name: 'Dùng JSON mẫu' }));
    expect((textarea as HTMLTextAreaElement).value.trim().startsWith('[')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra dữ liệu' }));

    expect(await screen.findByRole('heading', { name: 'Đã kiểm tra 2 mẫu drone' })).toHaveFocus();
    expect(screen.getByTestId('bulk-drone-model-preview-table')).toBeInTheDocument();
    expect(screen.getByTestId('bulk-drone-model-preview-mobile')).toBeInTheDocument();
    expect(onValidatedItemsChange).toHaveBeenLastCalledWith(DRONE_MODEL_BULK_JSON_SAMPLE);
  });

  it('invalidates the preview before JSON can be edited and requires validation again', async () => {
    const onValidatedItemsChange = vi.fn();
    render(
      <AdminDroneModelBulkImport
        onValidatedItemsChange={onValidatedItemsChange}
        pending={false}
        submissionError={null}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Dùng JSON mẫu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra dữ liệu' }));
    await screen.findByText('2 hợp lệ · 0 lỗi. Dữ liệu sẽ được kiểm tra lại khi tạo bản nháp.');
    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa JSON' }));

    expect(onValidatedItemsChange).toHaveBeenLastCalledWith(null);
    expect(
      screen.queryByText('2 hợp lệ · 0 lỗi. Dữ liệu sẽ được kiểm tra lại khi tạo bản nháp.'),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText('Danh sách mẫu drone dạng JSON')).toHaveFocus();
  });

  it('keeps invalid JSON, announces the indexed error, and disables controls while pending', async () => {
    const onValidatedItemsChange = vi.fn();
    const view = render(
      <AdminDroneModelBulkImport
        onValidatedItemsChange={onValidatedItemsChange}
        pending={false}
        submissionError={null}
      />,
    );
    const invalid = JSON.stringify([{ ...DRONE_MODEL_BULK_JSON_SAMPLE[0], status: 'ACTIVE' }]);
    fireEvent.change(screen.getByLabelText('Danh sách mẫu drone dạng JSON'), {
      target: { value: invalid },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra dữ liệu' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveFocus();
    expect(alert).toHaveTextContent('Mẫu số 1');
    expect(alert).toHaveTextContent('status');
    expect(screen.getByLabelText('Danh sách mẫu drone dạng JSON')).toHaveValue(invalid);
    expect(onValidatedItemsChange).toHaveBeenLastCalledWith(null);

    view.rerender(
      <AdminDroneModelBulkImport
        onValidatedItemsChange={onValidatedItemsChange}
        pending
        submissionError={null}
      />,
    );
    expect(screen.getByLabelText('Danh sách mẫu drone dạng JSON')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Kiểm tra dữ liệu' })).toBeDisabled();
  });
});
