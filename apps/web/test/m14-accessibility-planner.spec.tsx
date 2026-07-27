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
      <ValidationSummary
        errors={['Choose a drone.', 'Choose a battery.']}
        summaryRef={summaryRef}
      />,
    );

    expect(screen.getByRole('alert')).toHaveAttribute('tabindex', '-1');
    expect(screen.getByText('Choose a drone.')).toBeVisible();
    expect(screen.getByText('Choose a battery.')).toBeVisible();
  });

  it('focuses the admin dialog, closes with Escape, and has a keyboard focus boundary', () => {
    const close = vi.fn();
    render(
      <AdminDialog close={close} title="Accessible editor">
        <label htmlFor="dialog-field">Name</label>
        <input id="dialog-field" />
      </AdminDialog>,
    );

    expect(screen.getAllByRole('button', { name: 'Close dialog' })[1]).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(close).toHaveBeenCalledOnce();
  });

  it('keeps planner controls keyboard-operable and the mobile report free of a table scroller', () => {
    const routeEditor = source('src/features/flight-plans/components/route-editor.tsx');
    const report = source('src/features/flight-plans/components/flight-plan-report-page.tsx');
    const mapBoundary = source('src/components/shared/map-chunk-boundary.tsx');

    expect(routeEditor).toContain('Move waypoint ${index} up');
    expect(routeEditor).toContain('Move waypoint ${index} down');
    expect(routeEditor).toContain('role="tablist"');
    expect(routeEditor).toContain('min-h-11');
    expect(report).toContain('md:hidden');
    expect(report).toContain('hidden md:block');
    expect(report).not.toContain('overflow-x-auto');
    expect(mapBoundary).toContain('Continue with the coordinate editor');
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
