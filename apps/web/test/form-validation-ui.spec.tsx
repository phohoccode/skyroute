import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  FieldErrorMessage,
  FormErrorSummary,
  FormField,
  FormLevelError,
  focusFirstInvalidField,
} from '@web/components/shared/form-validation';
import { Input, Select, Textarea } from '@web/components/ui/form-controls';

describe('shared form validation presentation', () => {
  it('keeps helper text and connects a specific inline error to an invalid input', () => {
    render(
      <FormField
        description="Dùng email bạn thường xuyên truy cập."
        error="Hãy nhập địa chỉ email hợp lệ."
        id="email"
        label="Email"
      >
        <Input defaultValue="invalid" />
      </FormField>,
    );

    const input = screen.getByLabelText('Email');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'email-description email-error');
    expect(screen.getByText('Dùng email bạn thường xuyên truy cập.')).toHaveAttribute(
      'id',
      'email-description',
    );
    expect(screen.getByRole('alert')).toHaveAttribute('id', 'email-error');
    expect(input.className).toContain('aria-invalid:border-destructive');
  });

  it('does not reserve error space for a valid control', () => {
    const { container } = render(
      <FormField id="name" label="Tên">
        <Input />
      </FormField>,
    );

    expect(screen.getByLabelText('Tên')).not.toHaveAttribute('aria-invalid');
    expect(container.querySelector('#name-error')).not.toBeInTheDocument();
  });

  it('applies the same invalid semantics to disabled input, select, and textarea controls', () => {
    render(
      <>
        <FormField error="Giá trị đang khóa vẫn chưa hợp lệ." id="locked" label="Đang khóa">
          <Input disabled />
        </FormField>
        <FormField error="Hãy chọn một lựa chọn." id="option" label="Lựa chọn">
          <Select defaultValue="">
            <option value="">Chọn</option>
          </Select>
        </FormField>
        <FormField error="Hãy nhập mô tả." id="description" label="Mô tả">
          <Textarea />
        </FormField>
      </>,
    );

    expect(screen.getByLabelText('Đang khóa')).toBeDisabled();
    expect(screen.getByLabelText('Đang khóa')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Lựa chọn')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Mô tả')).toHaveAttribute('aria-invalid', 'true');
  });

  it('renders no empty error node when a message is absent', () => {
    const { container } = render(<FieldErrorMessage id="optional-error" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('deduplicates summary issues and focuses the selected field without exposing a path', () => {
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;

    render(
      <>
        <input id="rule-code" />
        <FormErrorSummary
          errors={[
            {
              id: 'rules.1.findingCodes',
              itemLabel: 'Quy tắc 2 - Mã phát hiện',
              message: 'Hãy chọn ít nhất một mã phát hiện.',
              targetId: 'rule-code',
            },
            {
              id: 'duplicate',
              itemLabel: 'Quy tắc 2 - Mã phát hiện',
              message: 'Hãy chọn ít nhất một mã phát hiện.',
              targetId: 'rule-code',
            },
          ]}
        />
      </>,
    );

    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByText('rules.1.findingCodes')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Quy tắc 2 - Mã phát hiện/ }));
    expect(screen.getByRole('textbox')).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'center' });
  });

  it('does not render an error summary without issues and keeps form errors separate', () => {
    const { rerender } = render(<FormErrorSummary errors={[]} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    rerender(<FormLevelError>Máy chủ tạm thời không khả dụng.</FormLevelError>);
    expect(screen.getByRole('alert')).toHaveTextContent('Máy chủ tạm thời không khả dụng.');
  });

  it('focuses the first enabled invalid field in display order', () => {
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    const { container } = render(
      <>
        <input aria-invalid="true" disabled />
        <button data-invalid="true" type="button">
          Chọn pin
        </button>
        <input aria-invalid="true" />
      </>,
    );

    expect(focusFirstInvalidField(container)).toBe(true);
    expect(screen.getByRole('button', { name: 'Chọn pin' })).toHaveFocus();
  });
});
