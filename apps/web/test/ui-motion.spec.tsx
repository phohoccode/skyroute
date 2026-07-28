import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ViewportShell } from '@web/components/shared/viewport-shell';
import { AdminDialog } from '@web/features/admin/components/admin-ui';
import { mapMotionDuration, motionDuration, motionEasing } from '@web/lib/motion';

const globalsCss = readFileSync(resolve(process.cwd(), 'src/app/globals.css'), 'utf8');

describe('UI motion system', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('exposes bounded shared durations and non-linear UI easings', () => {
    expect(motionDuration).toEqual({ fast: 140, instant: 80, normal: 200, slow: 280 });
    expect(Math.max(...Object.values(motionDuration))).toBeLessThanOrEqual(400);
    expect(Object.values(motionEasing).every((easing) => easing.startsWith('cubic-bezier('))).toBe(
      true,
    );
  });

  it('defines centralized CSS tokens and disables movement for reduced motion', () => {
    expect(globalsCss).toContain('--motion-duration-instant: 80ms');
    expect(globalsCss).toContain('--motion-duration-slow: 280ms');
    expect(globalsCss).toContain('@media (prefers-reduced-motion: reduce)');
    expect(globalsCss).toContain('.motion-step-enter');
    expect(globalsCss).toContain('.animate-spin');
    expect(globalsCss).toContain('animation: none !important');
  });

  it('removes MapLibre camera movement when reduced motion is requested', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true })) as unknown as typeof window.matchMedia,
    );
    expect(mapMotionDuration()).toBe(0);

    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false })) as unknown as typeof window.matchMedia,
    );
    expect(mapMotionDuration()).toBe(motionDuration.slow);
  });

  it('uses motion at the shell boundary without moving navigation into main', () => {
    render(
      <ViewportShell
        contentId="motion-content"
        header={<span>Header</span>}
        navigation={<nav>Navigation</nav>}
        shellTestId="motion-shell"
      >
        <p>Content</p>
      </ViewportShell>,
    );

    const main = document.querySelector('#motion-content');
    expect(main?.firstElementChild).toHaveClass('motion-page-enter');
    expect(main).not.toContainElement(screen.getByRole('complementary'));
  });

  it('opens dialogs with shared motion while Escape remains immediate', () => {
    const close = vi.fn();
    render(
      <AdminDialog close={close} description="Mô tả hộp thoại." title="Xác nhận">
        <button type="button">Thao tác</button>
      </AdminDialog>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Xác nhận' });
    expect(dialog).toHaveClass('ui-dialog-content');
    expect(document.querySelector('.ui-dialog-overlay')).toHaveAttribute('data-state', 'open');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(close).toHaveBeenCalledTimes(1);
  });
});
