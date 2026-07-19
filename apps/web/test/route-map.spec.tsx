import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  loadMapLibre,
  type MapLibreModule,
} from '@web/features/flight-plans/components/maplibre-loader';
import { RouteMap } from '@web/features/flight-plans/components/route-map';

const mapHarness = vi.hoisted(() => {
  type Handler = () => void;
  const maps: FakeMap[] = [];

  class FakeSource {
    readonly setData = vi.fn();
    readonly type = 'geojson';
  }

  class FakeMap {
    readonly addControl = vi.fn();
    readonly addLayer = vi.fn();
    readonly addSource = vi.fn((id: string) => this.sources.set(id, new FakeSource()));
    readonly easeTo = vi.fn();
    readonly fitBounds = vi.fn();
    readonly handlers = new Map<string, Handler>();
    readonly remove = vi.fn();
    readonly resize = vi.fn();
    readonly sources = new Map<string, FakeSource>();

    constructor() {
      maps.push(this);
    }

    emit(event: string): void {
      this.handlers.get(event)?.();
    }

    getLayer(): undefined {
      return undefined;
    }

    getSource(id: string): FakeSource | undefined {
      return this.sources.get(id);
    }

    on(event: string, handler: Handler): void {
      this.handlers.set(event, handler);
    }
  }

  class FakeMarker {
    constructor() {}

    addTo(): this {
      return this;
    }

    getLngLat(): Readonly<{ lat: number; lng: number }> {
      return { lat: 16, lng: 108 };
    }

    on(): void {}

    remove(): void {}

    setLngLat(): this {
      return this;
    }

    setDraggable(): this {
      return this;
    }
  }

  class FakeNavigationControl {}

  class FakeLngLatBounds {
    constructor() {}

    extend(): this {
      return this;
    }
  }

  return {
    mapLibre: {
      LngLatBounds: FakeLngLatBounds,
      Map: FakeMap,
      Marker: FakeMarker,
      NavigationControl: FakeNavigationControl,
    } as unknown as MapLibreModule,
    maps,
  };
});

vi.mock('@web/features/flight-plans/components/maplibre-loader', () => ({
  loadMapLibre: vi.fn(async () => mapHarness.mapLibre),
}));

describe('RouteMap', () => {
  beforeEach(() => {
    mapHarness.maps.splice(0);
    vi.mocked(loadMapLibre).mockClear();
  });

  it('creates one map, updates one stable route source, and disposes it on unmount', async () => {
    const { rerender, unmount } = render(
      <RouteMap
        fitInitialRoute
        isEditable
        interactionMode={null}
        layoutVersion={0}
        onMapClick={vi.fn()}
        onPointDragEnd={vi.fn()}
        onSelectPoint={vi.fn()}
        points={[
          { clientId: 'home', latitude: 16, longitude: 108, type: 'HOME' },
          { clientId: 'waypoint-1', latitude: 16.1, longitude: 108.1, type: 'WAYPOINT' },
        ]}
        selectedClientId={null}
      />,
    );

    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    const map = mapHarness.maps[0];
    map.emit('load');
    await waitFor(() =>
      expect(map.addSource).toHaveBeenCalledWith('flight-plan-route', expect.anything()),
    );

    rerender(
      <RouteMap
        fitInitialRoute
        isEditable
        interactionMode={null}
        layoutVersion={1}
        onMapClick={vi.fn()}
        onPointDragEnd={vi.fn()}
        onSelectPoint={vi.fn()}
        points={[
          { clientId: 'home', latitude: 16.2, longitude: 108.2, type: 'HOME' },
          { clientId: 'waypoint-1', latitude: 16.1, longitude: 108.1, type: 'WAYPOINT' },
        ]}
        selectedClientId="home"
      />,
    );

    await waitFor(() => expect(map.sources.get('flight-plan-route')?.setData).toHaveBeenCalled());
    expect(mapHarness.maps).toHaveLength(1);
    await waitFor(() => expect(map.resize).toHaveBeenCalled());
    unmount();
    expect(map.remove).toHaveBeenCalledOnce();
  });

  it('keeps route editing available and retries after a MapLibre load failure', async () => {
    vi.mocked(loadMapLibre).mockRejectedValueOnce(new Error('map style unavailable'));
    render(
      <RouteMap
        fitInitialRoute={false}
        isEditable
        interactionMode={null}
        layoutVersion={0}
        onMapClick={vi.fn()}
        onPointDragEnd={vi.fn()}
        onSelectPoint={vi.fn()}
        points={[]}
        selectedClientId={null}
      />,
    );

    expect(
      await screen.findByText(
        'This browser cannot display the map. You can still edit the route below.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry map' }));
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
  });
});
