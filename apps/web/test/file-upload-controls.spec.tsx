import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  FileDropzone,
  formatFileSize,
  validateFileSelection,
  type AcceptedFileTypes,
} from '@web/components/ui/file-dropzone';

const csvAccept = {
  'application/csv': ['.csv'],
  'application/vnd.ms-excel': ['.csv'],
  'text/csv': ['.csv'],
  'text/plain': ['.csv'],
} as const satisfies AcceptedFileTypes;

function csvFile(
  name = 'flight.csv',
  options: Readonly<{ content?: string; type?: string }> = {},
): File {
  return new File([options.content ?? 'time,latitude\n0,10.7'], name, {
    type: options.type ?? 'text/csv',
  });
}

function dataTransfer(files: readonly File[]) {
  return {
    dropEffect: 'none',
    files,
    items: files.map((file) => ({ kind: 'file', type: file.type })),
    types: ['Files'],
  };
}

function renderDropzone(props: Partial<React.ComponentProps<typeof FileDropzone>> = {}) {
  const onFilesSelected = vi.fn();
  const result = render(
    <FileDropzone
      accept={csvAccept}
      acceptedFileLabel="CSV"
      files={[]}
      maxSizeBytes={1_048_576}
      onFilesSelected={onFilesSelected}
      {...props}
    />,
  );
  return { ...result, onFilesSelected };
}

describe('FileDropzone', () => {
  it('renders the shared empty structure, helper copy and one labelled native input', () => {
    renderDropzone();

    expect(screen.getByText('Kéo và thả tệp CSV vào đây')).toBeInTheDocument();
    expect(screen.getByText('hoặc')).toBeInTheDocument();
    expect(screen.getByText('Chỉ hỗ trợ file .csv - Tối đa 1 MB')).toBeInTheDocument();
    const input = screen.getByLabelText('Chọn tệp CSV');
    expect(input).toHaveAttribute('type', 'file');
    expect(input).toHaveAttribute('accept', expect.stringContaining('.csv'));
    expect(input).toHaveAccessibleDescription(/Chỉ hỗ trợ file \.csv/);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(input.closest('label')?.querySelector('button')).toBeNull();
  });

  it('selects with the picker and supports keyboard activation without duplicate inputs', () => {
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');
    const { onFilesSelected } = renderDropzone();
    const input = screen.getByLabelText('Chọn tệp CSV');
    const file = csvFile();

    input.focus();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(click).toHaveBeenCalledOnce();
    fireEvent.change(input, { target: { files: [file] } });

    expect(onFilesSelected).toHaveBeenCalledWith([file]);
    expect(document.querySelectorAll('input[type="file"]')).toHaveLength(1);
    click.mockRestore();
  });

  it('shows stable drag feedback and accepts a valid dropped file', () => {
    const { onFilesSelected } = renderDropzone();
    const dropzone = screen.getByTestId('file-dropzone');
    const file = csvFile();
    const transfer = dataTransfer([file]);

    fireEvent.dragEnter(dropzone, { dataTransfer: transfer });
    expect(dropzone).toHaveAttribute('data-drag-state', 'valid');
    expect(screen.getByText('Thả tệp tại đây')).toBeInTheDocument();
    fireEvent.dragLeave(dropzone, { dataTransfer: transfer });
    expect(dropzone).toHaveAttribute('data-drag-state', 'idle');
    fireEvent.dragEnter(dropzone, { dataTransfer: transfer });
    fireEvent.drop(dropzone, { dataTransfer: transfer });

    expect(dropzone).toHaveAttribute('data-drag-state', 'idle');
    expect(onFilesSelected).toHaveBeenCalledWith([file]);
  });

  it('rejects invalid dropped files inline without emitting a selection', () => {
    const { onFilesSelected } = renderDropzone();
    const dropzone = screen.getByTestId('file-dropzone');
    const file = new File(['payload'], 'flight.exe', { type: 'application/octet-stream' });
    const transfer = dataTransfer([file]);

    fireEvent.dragEnter(dropzone, { dataTransfer: transfer });
    expect(dropzone).toHaveAttribute('data-drag-state', 'invalid');
    fireEvent.drop(dropzone, { dataTransfer: transfer });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Tệp này không đúng định dạng. Hãy chọn tệp CSV.',
    );
    expect(screen.getByLabelText('Chọn tệp CSV')).toHaveAttribute('aria-invalid', 'true');
    expect(onFilesSelected).not.toHaveBeenCalled();
  });

  it('keeps the valid selection visible when a replacement is invalid', () => {
    const selected = csvFile('selected-flight-log-with-a-very-long-name.csv');
    const remove = vi.fn();
    const { onFilesSelected } = renderDropzone({ files: [selected], onRemoveFile: remove });

    expect(screen.getByText(selected.name)).toHaveClass('break-all');
    expect(screen.getByText(formatFileSize(selected.size))).toBeInTheDocument();
    const replacement = new File(['bad'], 'replacement.json', { type: 'application/json' });
    fireEvent.change(screen.getByLabelText('Thay tệp'), {
      target: { files: [replacement] },
    });

    expect(screen.getByText(selected.name)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/không đúng định dạng/i);
    expect(onFilesSelected).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: `Xóa ${selected.name}` }));
    expect(remove).toHaveBeenCalledWith(0);
  });

  it('announces external errors and exposes validating, uploading and progress states', () => {
    const { rerender } = render(
      <FileDropzone
        accept={csvAccept}
        acceptedFileLabel="CSV"
        error="Tệp CSV chưa đúng cấu trúc yêu cầu."
        files={[]}
        maxSizeBytes={1_048_576}
        onFilesSelected={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Tệp CSV chưa đúng cấu trúc yêu cầu.');

    rerender(
      <FileDropzone
        accept={csvAccept}
        acceptedFileLabel="CSV"
        files={[csvFile()]}
        maxSizeBytes={1_048_576}
        onFilesSelected={vi.fn()}
        status={{ kind: 'validating', label: 'Đang kiểm tra dữ liệu...' }}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Đang kiểm tra dữ liệu...');
    expect(screen.getByLabelText('Thay tệp')).toBeDisabled();

    rerender(
      <FileDropzone
        accept={csvAccept}
        acceptedFileLabel="CSV"
        files={[csvFile()]}
        maxSizeBytes={1_048_576}
        onFilesSelected={vi.fn()}
        status={{ kind: 'uploading', label: 'Đang tải lên... 42%', progress: 42 }}
      />,
    );
    expect(screen.getByRole('progressbar', { name: 'Đang tải lên... 42%' })).toHaveValue(42);
  });

  it('blocks picker and drop interactions while disabled', () => {
    const { onFilesSelected } = renderDropzone({ disabled: true });
    const input = screen.getByLabelText('Chọn tệp CSV');
    const file = csvFile();
    expect(input).toBeDisabled();
    fireEvent.drop(screen.getByTestId('file-dropzone'), { dataTransfer: dataTransfer([file]) });
    expect(onFilesSelected).not.toHaveBeenCalled();
  });

  it('rejects too many files for a single-file workflow', () => {
    const { onFilesSelected } = renderDropzone();
    fireEvent.change(screen.getByLabelText('Chọn tệp CSV'), {
      target: { files: [csvFile('one.csv'), csvFile('two.csv')] },
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Mỗi lần chỉ có thể chọn một tệp.');
    expect(onFilesSelected).not.toHaveBeenCalled();
  });
});

describe('file selection validation', () => {
  const options = {
    accept: csvAccept,
    acceptedFileLabel: 'CSV',
    maxFiles: 1,
    maxSizeBytes: 100,
  } as const;

  it('accepts matching extension and MIME, uppercase extension and an empty browser MIME', () => {
    expect(validateFileSelection([csvFile('flight.CSV')], options)).toEqual({ valid: true });
    expect(validateFileSelection([csvFile('flight.csv', { type: '' })], options)).toEqual({
      valid: true,
    });
  });

  it('rejects extension, MIME and double-extension mismatches', () => {
    expect(validateFileSelection([csvFile('flight.json')], options)).toMatchObject({
      valid: false,
      code: 'WRONG_TYPE',
    });
    expect(
      validateFileSelection([csvFile('flight.csv', { type: 'application/json' })], options),
    ).toMatchObject({ valid: false, code: 'WRONG_TYPE' });
    expect(validateFileSelection([csvFile('flight.csv.exe')], options)).toMatchObject({
      valid: false,
      code: 'WRONG_TYPE',
    });
  });

  it('accepts the exact size boundary and rejects one byte over it', () => {
    const boundaryOptions = { ...options, maxSizeBytes: 10 };
    expect(
      validateFileSelection([csvFile('flight.csv', { content: '1234567890' })], boundaryOptions),
    ).toEqual({ valid: true });
    expect(
      validateFileSelection([csvFile('flight.csv', { content: '12345678901' })], boundaryOptions),
    ).toMatchObject({ valid: false, code: 'TOO_LARGE' });
  });

  it('rejects a zero-byte file explicitly', () => {
    expect(validateFileSelection([csvFile('flight.csv', { content: '' })], options)).toMatchObject({
      valid: false,
      code: 'EMPTY',
    });
  });
});
