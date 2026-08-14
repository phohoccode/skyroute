import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { Button, buttonStyles } from '@web/components/ui/button';
import { Card, CardBody, CardFooter, CardHeader } from '@web/components/ui/card';
import { fieldControlStyles, Input, Select, Textarea } from '@web/components/ui/form-controls';

describe('UI visual system', () => {
  it('keeps button variants rectangular with stable semantic sizes and states', () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <Button onClick={onClick} variant="primary">
        Lưu thay đổi
      </Button>,
    );

    const button = screen.getByRole('button', { name: 'Lưu thay đổi' });
    expect(button).toHaveClass('rounded-none', 'min-h-11', 'border-primary', 'bg-primary');
    expect(button).toHaveAttribute('data-size', 'default');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();

    rerender(
      <Button pending pendingLabel="Đang lưu..." variant="primary">
        Lưu thay đổi
      </Button>,
    );
    expect(screen.getByRole('button', { name: 'Đang lưu...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Đang lưu...' })).toHaveAttribute(
      'aria-busy',
      'true',
    );

    expect(buttonStyles({ size: 'sm' })).toContain('min-h-11');
    expect(buttonStyles({ size: 'sm' })).toContain('sm:min-h-10');
    expect(buttonStyles({ size: 'lg' })).toContain('min-h-12');
    expect(buttonStyles({ size: 'icon' })).toContain('size-11');
    expect(buttonStyles({ variant: 'destructive' })).toContain('bg-destructive');
    expect(buttonStyles({ variant: 'ghost' })).toContain('border-transparent');
    expect(fieldControlStyles({ size: 'sm' })).toContain('h-11');
    expect(fieldControlStyles({ size: 'sm' })).toContain('sm:h-10');
  });

  it('gives input, select, and textarea the same border and focus language', () => {
    render(
      <>
        <label htmlFor="name">Tên</label>
        <Input aria-invalid="true" id="name" placeholder="Nhập tên" />
        <label htmlFor="status">Trạng thái</label>
        <Select id="status">
          <option>Đang hoạt động</option>
        </Select>
        <label htmlFor="notes">Ghi chú</label>
        <Textarea disabled id="notes" />
      </>,
    );

    expect(screen.getByLabelText('Tên')).toHaveClass(
      'h-11',
      'rounded-none',
      'border-input',
      'aria-invalid:border-destructive',
    );
    expect(screen.getByLabelText('Trạng thái')).toHaveClass('h-11', 'rounded-none', 'border-input');
    expect(screen.getByLabelText('Ghi chú')).toHaveClass(
      'min-h-24',
      'rounded-none',
      'border-input',
    );
    expect(screen.getByLabelText('Ghi chú')).toBeDisabled();
  });

  it('uses border-led cards without default elevation', () => {
    render(
      <Card data-testid="card">
        <CardHeader>Tiêu đề</CardHeader>
        <CardBody>Nội dung</CardBody>
        <CardFooter>Thao tác</CardFooter>
      </Card>,
    );

    const card = screen.getByTestId('card');
    expect(card).toHaveClass('rounded-none', 'border', 'bg-card');
    expect(card.className).not.toMatch(/shadow/);
    expect(screen.getByText('Tiêu đề')).toHaveClass('border-b');
    expect(screen.getByText('Thao tác')).toHaveClass('border-t');
  });

  it('defines zero-radius tokens while retaining explicit semantic circles', () => {
    const sourceRoot = resolve(__dirname, '../src');
    const css = readFileSync(resolve(sourceRoot, 'app/globals.css'), 'utf8');
    const routeMap = readFileSync(
      resolve(sourceRoot, 'features/flight-plans/components/route-map.tsx'),
      'utf8',
    );
    const timeline = readFileSync(
      resolve(sourceRoot, 'features/flight-plans/components/route-calculation-panel.tsx'),
      'utf8',
    );

    expect(css).toContain('--radius: 0rem');
    expect(css).toContain('--radius-md: 0rem');
    expect(css).toContain('.maplibregl-ctrl-group');
    expect(routeMap).toContain('rounded-full');
    expect(timeline).toContain('rounded-full');
  });
});
