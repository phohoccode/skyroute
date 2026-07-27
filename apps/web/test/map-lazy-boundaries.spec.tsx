import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MapChunkBoundary } from '@web/components/shared/map-chunk-boundary';
import { RestrictedZoneMapLoading } from '@web/features/admin/components/lazy-restricted-zone-map-canvas';
import { RouteMapLoading } from '@web/features/flight-plans/components/lazy-route-map';

function BrokenMap(): never {
  throw new Error('simulated chunk failure');
}

afterEach(() => vi.restoreAllMocks());

describe('map lazy-loading boundaries', () => {
  it('keeps stable dimensions while route and restricted-zone maps load', () => {
    const { rerender } = render(<RouteMapLoading />);
    expect(screen.getByRole('status', { name: 'Loading route map' })).toHaveClass('min-h-80');

    rerender(<RestrictedZoneMapLoading />);
    expect(screen.getByRole('status', { name: 'Loading restricted zone map' })).toHaveClass('h-72');
  });

  it('contains a map chunk failure and offers a retry without replacing the page', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <MapChunkBoundary fallbackClassName="h-72">
        <BrokenMap />
      </MapChunkBoundary>,
    );

    expect(screen.getByRole('alert')).toHaveClass('h-72');
    expect(screen.getByText('The map component could not load.')).toBeVisible();
    expect(screen.getByText(/continue with the coordinate editor/i)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Retry map' })).toBeEnabled();
  });

  it('keeps MapLibre behind explicit dynamic source boundaries', () => {
    const webRoot = resolve(__dirname, '..');
    const routeEditor = readFileSync(
      resolve(webRoot, 'src/features/flight-plans/components/route-editor.tsx'),
      'utf8',
    );
    const restrictedEditor = readFileSync(
      resolve(webRoot, 'src/features/admin/components/restricted-zone-map-editor.tsx'),
      'utf8',
    );
    const landing = readFileSync(resolve(webRoot, 'src/app/page.tsx'), 'utf8');

    expect(routeEditor).toContain("from './lazy-route-map'");
    expect(routeEditor).not.toMatch(/from ['"]\.\/route-map['"]/);
    expect(restrictedEditor).toContain('lazy-restricted-zone-map-canvas');
    expect(restrictedEditor).not.toContain('maplibre-gl');
    expect(landing).not.toContain('maplibre');
  });
});
