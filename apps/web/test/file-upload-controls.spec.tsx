import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { FileUploadButton } from '@web/components/shared/file-upload-button';
import { formatFileSize, SelectedFileSummary } from '@web/components/shared/selected-file-summary';

describe('shared file upload controls', () => {
  it('keeps a labelled native file input behind a consistent accessible trigger', () => {
    const onFileSelect = vi.fn();
    render(
      <FileUploadButton
        accept=".csv,text/csv"
        description="Chấp nhận tệp CSV, tối đa 1 MB."
        label="Chọn tệp CSV"
        onFileSelect={onFileSelect}
      />,
    );

    const input = screen.getByLabelText('Chọn tệp CSV');
    const trigger = screen.getByText('Chọn tệp CSV').closest('label');
    expect(input).toHaveAttribute('type', 'file');
    expect(input).toHaveAttribute('accept', '.csv,text/csv');
    expect(input).toHaveAccessibleDescription('Chấp nhận tệp CSV, tối đa 1 MB.');
    expect(trigger).toHaveClass('min-h-11', 'w-full', 'sm:w-auto');
    expect(trigger?.querySelector('.lucide-upload')).not.toBeNull();

    input.focus();
    expect(input).toHaveFocus();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input).not.toBeDisabled();
  });

  it('emits every selection and resets the native value so the same file can be selected again', () => {
    const onFileSelect = vi.fn();
    render(
      <FileUploadButton accept=".csv,text/csv" label="Chọn tệp CSV" onFileSelect={onFileSelect} />,
    );
    const input = screen.getByLabelText('Chọn tệp CSV');
    const file = new File(['time,latitude\n0,10.7'], 'flight.csv', { type: 'text/csv' });

    fireEvent.change(input, { target: { files: [file] } });
    fireEvent.change(input, { target: { files: [file] } });

    expect(onFileSelect).toHaveBeenCalledTimes(2);
    expect(onFileSelect).toHaveBeenNthCalledWith(1, file);
    expect(input).toHaveValue('');
  });

  it('associates validation errors and exposes a disabled pending state', () => {
    const { rerender } = render(
      <FileUploadButton
        accept=".geojson"
        error="Tệp GeoJSON không hợp lệ."
        label="Chọn tệp GeoJSON"
        onFileSelect={vi.fn()}
      />,
    );
    const input = screen.getByLabelText('Chọn tệp GeoJSON');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Tệp GeoJSON không hợp lệ.');

    rerender(
      <FileUploadButton
        accept=".geojson"
        label="Chọn tệp GeoJSON"
        onFileSelect={vi.fn()}
        pending
        pendingLabel="Đang xác thực tệp..."
      />,
    );
    expect(screen.getByLabelText('Đang xác thực tệp...')).toBeDisabled();
    expect(screen.getByText('Đang xác thực tệp...').parentElement).toContainElement(
      document.querySelector('.lucide-loader-circle'),
    );
  });

  it('renders a responsive selected-file summary with replace and remove actions', () => {
    const remove = vi.fn();
    const file = new File(['{}'], 'restricted-zone-with-a-long-name.geojson', {
      type: 'application/geo+json',
    });
    render(
      <SelectedFileSummary
        file={file}
        onRemove={remove}
        replaceControl={<button type="button">Thay tệp</button>}
        statusLabel="Tệp đã vượt qua kiểm tra ban đầu."
      />,
    );

    expect(screen.getByRole('region', { name: 'Tệp đã chọn' })).toHaveClass('min-w-0');
    expect(screen.getByText(file.name)).toHaveClass('break-all');
    expect(screen.getByText(/application\/geo\+json/)).toBeInTheDocument();
    expect(screen.getByText('Tệp đã vượt qua kiểm tra ban đầu.')).toBeInTheDocument();
    const removeButton = screen.getByRole('button', { name: 'Xóa lựa chọn' });
    expect(removeButton).toHaveClass('min-h-11', 'w-full', 'sm:w-auto');
    fireEvent.click(removeButton);
    expect(remove).toHaveBeenCalledOnce();
  });

  it('formats file sizes without exposing a local path', () => {
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(1_536)).toBe('1.5 KB');
    expect(formatFileSize(1_048_576)).toBe('1 MB');
  });
});
