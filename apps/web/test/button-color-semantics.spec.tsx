import { fireEvent, render, screen } from '@testing-library/react';
import { Trash2 } from 'lucide-react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { Button, buttonStyles, type ButtonVariant } from '@web/components/ui/button';

describe('button color semantics', () => {
  it.each<[ButtonVariant, string]>([
    ['primary', 'bg-primary'],
    ['secondary', 'bg-secondary'],
    ['outline', 'bg-background'],
    ['ghost', 'bg-transparent'],
    ['destructive', 'bg-destructive'],
    ['caution', 'bg-caution'],
    ['link', 'text-primary'],
  ])('renders the %s variant through the shared primitive', (variant, expectedClass) => {
    render(<Button variant={variant}>{variant}</Button>);

    const button = screen.getByRole('button', { name: variant });
    expect(button).toHaveAttribute('data-variant', variant);
    expect(button).toHaveClass(expectedClass, 'focus-visible:ring-2');
  });

  it('keeps disabled, pending, focus, icon, and click behavior independent from color', () => {
    const onClick = vi.fn();
    render(
      <>
        <Button disabled onClick={onClick} variant="destructive">
          Xóa
        </Button>
        <Button pending pendingLabel="Đang lưu..." variant="primary">
          Lưu
        </Button>
        <Button aria-label="Xóa điểm" onClick={onClick} size="icon" variant="destructive">
          <Trash2 aria-hidden="true" className="size-4" />
        </Button>
      </>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Xóa' }));
    fireEvent.click(screen.getByRole('button', { name: 'Đang lưu...' }));
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Đang lưu...' })).toHaveAttribute(
      'aria-busy',
      'true',
    );

    const iconButton = screen.getByRole('button', { name: 'Xóa điểm' });
    iconButton.focus();
    expect(iconButton).toHaveFocus();
    expect(iconButton).toHaveClass('size-11');
    fireEvent.click(iconButton);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('keeps archive actions cautionary and active map modes color-independent', () => {
    const sourceRoot = resolve(__dirname, '../src');
    const archiveSources = [
      'features/drones/components/drone-inventory-panels.tsx',
      'features/flight-plans/components/flight-plan-list-page.tsx',
      'features/admin/components/admin-users-page.tsx',
      'features/admin/components/admin-drone-model-detail-page.tsx',
      'features/admin/components/admin-restricted-zone-detail-page.tsx',
      'features/admin/components/admin-safety-rule-detail-page.tsx',
    ].map((path) => readFileSync(resolve(sourceRoot, path), 'utf8'));
    const geometryToolbar = readFileSync(
      resolve(sourceRoot, 'features/admin/components/geometry-editor/geometry-editor-toolbar.tsx'),
      'utf8',
    );

    for (const source of archiveSources) {
      expect(source).toContain('caution');
    }
    expect(geometryToolbar).toContain('aria-pressed');
    expect(geometryToolbar).toContain('bg-accent');
    expect(geometryToolbar).not.toContain('bg-primary text-primary-foreground');
    expect(buttonStyles({ variant: 'caution' })).not.toContain('bg-warning');
  });
});
