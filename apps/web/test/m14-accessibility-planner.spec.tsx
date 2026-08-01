import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ValidationSummary } from '@web/components/shared/accessibility';
import { AdminDialog } from '@web/features/admin/components/admin-ui';

const webRoot = resolve(__dirname, '..');

function source(path: string): string {
  return readFileSync(resolve(webRoot, path), 'utf8');
}

describe('M14 accessibility and responsive planner', () => {
  it('renders an announced, focusable validation summary', () => {
    const summaryRef = createRef<HTMLDivElement>();
    render(
      <ValidationSummary errors={['Hãy chọn drone.', 'Hãy chọn pin.']} summaryRef={summaryRef} />,
    );

    expect(screen.getByRole('alert')).toHaveAttribute('tabindex', '-1');
    expect(screen.getByText('Hãy chọn drone.')).toBeVisible();
    expect(screen.getByText('Hãy chọn pin.')).toBeVisible();
  });

  it('focuses the admin dialog, closes with Escape, and has a keyboard focus boundary', () => {
    const close = vi.fn();
    render(
      <AdminDialog close={close} description="Chỉnh sửa trường kiểm thử." title="Accessible editor">
        <label htmlFor="dialog-field">Tên</label>
        <input id="dialog-field" />
      </AdminDialog>,
    );

    expect(screen.getByLabelText('Tên')).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(close).toHaveBeenCalledOnce();
  });

  it('keeps planner controls keyboard-operable and the mobile report free of a table scroller', () => {
    const routeEditor = source('src/features/flight-plans/components/route-editor.tsx');
    const report = source('src/features/flight-plans/components/flight-plan-report-page.tsx');
    const mapBoundary = source('src/components/shared/map-chunk-boundary.tsx');

    expect(routeEditor).toContain('Di chuyển điểm hành trình ${index} lên');
    expect(routeEditor).toContain('Di chuyển điểm hành trình ${index} xuống');
    expect(routeEditor).toContain('route-point-inspector');
    expect(routeEditor).toContain('inert={isWaypointPanelOpen ? undefined : true}');
    expect(routeEditor).toContain('lg:w-[clamp(22.5rem,34vw,27.5rem)]');
    expect(routeEditor).toContain('max-h-[min(78%,32rem)]');
    expect(routeEditor).toContain('overflow-y-auto');
    expect(routeEditor).toContain('min-h-11');
    expect(report).toContain('md:hidden');
    expect(report).toContain('hidden md:block');
    expect(report).not.toContain('overflow-x-auto');
    expect(mapBoundary).toContain('Tiếp tục bằng trình chỉnh sửa tọa độ');
    expect(mapBoundary).not.toContain('window.location.reload');
  });

  it('has no positive tab index and retains explicit error associations in key forms', () => {
    const files = [
      'src/components/shared/app-shell.tsx',
      'src/features/admin/components/admin-ui.tsx',
      'src/features/admin/components/admin-drone-model-form.tsx',
      'src/features/admin/components/admin-restricted-zone-form.tsx',
      'src/features/admin/components/admin-safety-rule-form.tsx',
      'src/features/drones/components/drone-management-page.tsx',
      'src/features/flight-logs/components/flight-log-list-page.tsx',
      'src/features/flight-plans/components/flight-plan-wizard.tsx',
      'src/features/flight-plans/components/route-editor.tsx',
    ].map(source);
    const combined = files.join('\n');

    expect(combined).not.toMatch(/tabIndex=\{[1-9]/);
    expect(combined).toContain('aria-describedby');
    expect(combined).toContain('aria-invalid');
    expect(combined).toContain('ValidationSummary');
  });
});
