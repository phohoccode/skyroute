import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadMapLibre, type MapLibreModule } from '@web/lib/map/maplibre-loader';
import {
  RESTRICTED_ZONE_VIEWPORT_SETTLE_MS,
  RouteMap,
} from '@web/features/flight-plans/components/route-map';
import { routeSourceId } from '@web/features/flight-plans/components/route-geojson';

const mapHarness = vi.hoisted(() => {
  type Handler = (...arguments_: unknown[]) => void;
  const maps: FakeMap[] = [];
  const markers: FakeMarker[] = [];

  class FakeSource {
    readonly setData = vi.fn();
    readonly type = 'geojson';
  }

  class FakeMap {
    readonly canvas = document.createElement('canvas');
    readonly container: HTMLElement;
    readonly controls: Array<{ onRemove?(): void }> = [];
    readonly controlContainer = document.createElement('div');
    readonly addControl = vi.fn(
      (control: { onAdd?(map: FakeMap): HTMLElement; onRemove?(): void }, position?: string) => {
        this.controls.push(control);
        if (position !== 'top-right' || control.onAdd === undefined) return;
        this.controlContainer.append(control.onAdd(this));
      },
    );
    readonly addLayer = vi.fn((layer: Readonly<{ id: string }>, beforeId?: string) => {
      void beforeId;
      this.layers.add(layer.id);
    });
    readonly addSource = vi.fn((id: string) => this.sources.set(id, new FakeSource()));
    readonly easeTo = vi.fn();
    readonly fitBounds = vi.fn();
    readonly getZoom = vi.fn(() => 10);
    readonly getBounds = vi.fn(() => ({
      getEast: () => 106.9,
      getNorth: () => 21.2,
      getSouth: () => 20.8,
      getWest: () => 105.6,
    }));
    readonly handlers = new Map<string, Set<Handler>>();
    readonly layers = new Set<string>();
    readonly off = vi.fn((event: string, handler: Handler) => {
      this.handlers.get(event)?.delete(handler);
    });
    readonly options: Record<string, unknown>;
    readonly queryRenderedFeatures = vi.fn(() => []);
    readonly remove = vi.fn(() => {
      this.controls.forEach((control) => control.onRemove?.());
    });
    readonly resize = vi.fn();
    readonly sources = new Map<string, FakeSource>();

    constructor(options: Record<string, unknown>) {
      this.options = options;
      const container = options.container;
      if (!(container instanceof HTMLElement)) throw new Error('Expected a map container');
      this.container = container;
      this.container.classList.add('maplibregl-map');
      this.canvas.className = 'maplibregl-canvas';
      this.container.append(this.canvas);
      this.controlContainer.className = 'maplibregl-ctrl-top-right';
      this.container.append(this.controlContainer);
      maps.push(this);
    }

    emit(event: string, ...arguments_: unknown[]): void {
      for (const handler of this.handlers.get(event) ?? []) handler(...arguments_);
    }

    getLayer(id: string): Readonly<{ id: string }> | undefined {
      return this.layers.has(id) ? { id } : undefined;
    }

    getCanvas(): HTMLCanvasElement {
      return this.canvas;
    }

    isStyleLoaded(): boolean {
      return this.layers.size > 0;
    }

    loaded(): boolean {
      return this.layers.size > 0;
    }

    getSource(id: string): FakeSource | undefined {
      return this.sources.get(id);
    }

    getStyle(): Readonly<{ layers: readonly Readonly<{ id: string; type: string }>[] }> {
      return {
        layers: [
          { id: 'basemap-background', type: 'background' },
          { id: 'basemap-road', type: 'line' },
          { id: 'basemap-place-label', type: 'symbol' },
        ],
      };
    }

    on(event: string, handler: Handler): void {
      const handlers = this.handlers.get(event) ?? new Set<Handler>();
      handlers.add(handler);
      this.handlers.set(event, handlers);
    }
  }

  class FakeMarker {
    readonly element: HTMLElement | undefined;
    readonly handlers = new Map<string, Handler>();
    readonly remove = vi.fn();
    readonly setDraggable = vi.fn(() => this);
    readonly setLngLat = vi.fn(() => this);

    constructor(options?: Readonly<{ element?: HTMLElement }>) {
      this.element = options?.element;
      markers.push(this);
    }

    addTo(): this {
      return this;
    }

    getLngLat(): Readonly<{ lat: number; lng: number }> {
      return { lat: 16, lng: 108 };
    }

    emit(event: string): void {
      this.handlers.get(event)?.();
    }

    on(event: string, handler: Handler): void {
      this.handlers.set(event, handler);
    }
  }

  class FakeNavigationControl {
    readonly element = document.createElement('div');

    constructor() {
      this.element.className = 'maplibregl-ctrl maplibregl-ctrl-group';
      ['Phóng to', 'Thu nhỏ', 'Đặt lại hướng Bắc'].forEach((label) => {
        const button = document.createElement('button');
        button.setAttribute('aria-label', label);
        this.element.append(button);
      });
    }

    onAdd(): HTMLElement {
      return this.element;
    }

    onRemove(): void {
      this.element.remove();
    }
  }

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
    markers,
  };
});

vi.mock('@web/lib/map/maplibre-loader', () => ({
  loadMapLibre: vi.fn(async () => mapHarness.mapLibre),
}));

function createPosition(latitude = 10.7769, longitude = 106.7009): GeolocationPosition {
  return {
    coords: {
      accuracy: 5,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      latitude,
      longitude,
      speed: null,
      toJSON: () => ({}),
    },
    timestamp: Date.now(),
    toJSON: () => ({}),
  };
}

describe('RouteMap', () => {
  beforeEach(() => {
    mapHarness.maps.splice(0);
    mapHarness.markers.splice(0);
    vi.mocked(loadMapLibre).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'geolocation');
    Reflect.deleteProperty(navigator, 'permissions');
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('places location action in the toolbar outside every MapLibre overlay', async () => {
    const props = {
      fitInitialRoute: false,
      isEditable: true,
      interactionMode: null,
      layoutVersion: 0,
      onMapClick: vi.fn(),
      onPointDragEnd: vi.fn(),
      onSelectPoint: vi.fn(),
      points: [],
      selectedClientId: null,
    } as const;
    render(<RouteMap {...props} />);

    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    const map = mapHarness.maps[0];
    const locateButton = await screen.findByRole('button', {
      name: 'Dùng vị trí của tôi làm điểm xuất phát',
    });
    expect(screen.getByTestId('route-map-toolbar')).toContainElement(locateButton);
    expect(locateButton.closest('.maplibregl-ctrl-top-right')).toBeNull();
    expect(locateButton.closest('[role="application"]')).toBeNull();
    expect(locateButton).not.toHaveClass('absolute', 'top-26', 'right-3');
    expect(map?.addControl.mock.calls[0]?.[1]).toBe('top-right');
    expect(map?.addControl).toHaveBeenCalledOnce();
    expect(map?.controlContainer.children).toHaveLength(1);
    expect(mapHarness.maps).toHaveLength(1);
    expect(map?.remove).not.toHaveBeenCalled();
  });

  it('keeps the MapLibre-owned host classes and canvas when interaction mode changes', async () => {
    const props = {
      fitInitialRoute: false,
      isEditable: true,
      layoutVersion: 0,
      onMapClick: vi.fn(),
      onPointDragEnd: vi.fn(),
      onSelectPoint: vi.fn(),
      points: [],
      selectedClientId: null,
    } as const;
    const { rerender } = render(<RouteMap {...props} interactionMode={null} />);

    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    const host = screen.getByTestId('route-map-canvas-host');
    expect(host).toHaveClass('maplibregl-map');
    expect(host).toHaveClass('route-map-canvas-host');
    expect(host).not.toHaveClass('absolute', 'inset-0');
    expect(host.querySelector('.maplibregl-canvas')).toBeInTheDocument();

    rerender(<RouteMap {...props} interactionMode="SET_HOME" />);

    expect(host).toHaveClass('maplibregl-map');
    expect(host.querySelector('.maplibregl-canvas')).toBeInTheDocument();
    expect(host.parentElement).toHaveAttribute('data-interaction-active', 'true');
    expect(mapHarness.maps).toHaveLength(1);
  });

  it('shows map loading until style readiness', async () => {
    const props = {
      fitInitialRoute: false,
      isEditable: true,
      interactionMode: null,
      layoutVersion: 0,
      onMapClick: vi.fn(),
      onPointDragEnd: vi.fn(),
      onSelectPoint: vi.fn(),
      points: [],
      selectedClientId: null,
    } as const;
    render(<RouteMap {...props} />);

    expect(screen.getByRole('status')).toHaveTextContent('Đang tải bản đồ...');
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    mapHarness.maps[0]?.emit('style.load');
    await waitFor(() => expect(screen.queryByText('Đang tải bản đồ...')).not.toBeInTheDocument());
  });

  it('shows the coordinate-editing fallback when WebGL map construction fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    class UnsupportedMap {
      constructor() {
        throw new Error('WebGL unavailable');
      }
    }
    vi.mocked(loadMapLibre).mockResolvedValueOnce({
      ...mapHarness.mapLibre,
      Map: UnsupportedMap,
    } as unknown as MapLibreModule);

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
        'Trình duyệt hoặc thiết bị không hỗ trợ WebGL cần thiết cho bản đồ. Bạn vẫn có thể nhập tọa độ thủ công.',
      ),
    ).toBeInTheDocument();
    expect(console.error).toHaveBeenCalledWith('[SKYROUTE_BASEMAP_ERROR]', { kind: 'WEBGL' });
  });

  it('turns a style setup exception into a visible fallback', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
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
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    mapHarness.maps[0]?.addSource.mockImplementationOnce(() => {
      throw new Error('Invalid style lifecycle');
    });

    mapHarness.maps[0]?.emit('style.load');

    expect(
      await screen.findByText(
        'Không thể tải bản đồ nền. Bạn vẫn có thể nhập tọa độ thủ công hoặc thử lại.',
      ),
    ).toBeInTheDocument();
    expect(console.error).toHaveBeenCalledWith('[SKYROUTE_BASEMAP_ERROR]', { kind: 'STYLE' });
  });

  it('requests geolocation only on demand and displays it without changing the route', async () => {
    const onMapClick = vi.fn();
    const onPointDragEnd = vi.fn();
    const onSelectPoint = vi.fn();
    const getCurrentPosition = vi.fn(
      (success: PositionCallback, _error: PositionErrorCallback, _options?: PositionOptions) => {
        void _error;
        void _options;
        success({
          coords: {
            accuracy: 5,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            latitude: 10.7769,
            longitude: 106.7009,
            speed: null,
            toJSON: () => ({}),
          },
          timestamp: Date.now(),
          toJSON: () => ({}),
        });
      },
    );
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    render(
      <RouteMap
        fitInitialRoute={false}
        isEditable
        interactionMode={null}
        layoutVersion={0}
        onMapClick={onMapClick}
        onPointDragEnd={onPointDragEnd}
        onSelectPoint={onSelectPoint}
        points={[]}
        selectedClientId={null}
      />,
    );

    expect(getCurrentPosition).not.toHaveBeenCalled();
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    const map = mapHarness.maps[0]!;
    map.emit('style.load');
    fireEvent.click(screen.getByRole('button', { name: 'Dùng vị trí của tôi làm điểm xuất phát' }));

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Đã xác định vị trí. Điểm xuất phát hiện tại được giữ nguyên.',
      ),
    );
    expect(getCurrentPosition).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), {
      enableHighAccuracy: true,
      maximumAge: 30_000,
      timeout: 10_000,
    });
    expect(map.easeTo).toHaveBeenCalledWith({
      center: [106.7009, 10.7769],
      duration: expect.any(Number),
      zoom: 15,
    });
    expect(
      mapHarness.markers.some(
        (marker) => marker.element?.getAttribute('aria-label') === 'Vị trí hiện tại của bạn',
      ),
    ).toBe(true);
    expect(onMapClick).not.toHaveBeenCalled();
    expect(onPointDragEnd).not.toHaveBeenCalled();
    expect(onSelectPoint).not.toHaveBeenCalled();
  });

  it('reports denied and unsupported geolocation without exposing coordinates', async () => {
    const getCurrentPosition = vi.fn((_success: PositionCallback, error: PositionErrorCallback) => {
      error({
        code: 1,
        message: 'browser detail',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      });
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    const view = render(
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
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    mapHarness.maps[0]?.emit('style.load');
    fireEvent.click(screen.getByRole('button', { name: 'Dùng vị trí của tôi làm điểm xuất phát' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Trình duyệt chưa cho phép truy cập vị trí.',
    );
    expect(screen.getByRole('alert')).not.toHaveTextContent('browser detail');

    view.unmount();
    mapHarness.maps.splice(0);
    Reflect.deleteProperty(navigator, 'geolocation');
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
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    mapHarness.maps[0]?.emit('style.load');
    fireEvent.click(screen.getByRole('button', { name: 'Dùng vị trí của tôi làm điểm xuất phát' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Trình duyệt này không hỗ trợ xác định vị trí.',
    );
  });

  it.each(['granted', 'prompt'] as const)(
    'calls geolocation after the user click when permission state is %s',
    async (permissionState) => {
      const query = vi.fn().mockResolvedValue({ state: permissionState });
      const getCurrentPosition = vi.fn();
      Object.defineProperty(navigator, 'permissions', {
        configurable: true,
        value: { query },
      });
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: { getCurrentPosition },
      });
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
      await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
      mapHarness.maps[0]?.emit('style.load');

      fireEvent.click(
        screen.getByRole('button', { name: 'Dùng vị trí của tôi làm điểm xuất phát' }),
      );

      await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledOnce());
      await waitFor(() => expect(query).toHaveBeenCalledWith({ name: 'geolocation' }));
    },
  );

  it('does not repeat a geolocation request when the permission state is denied', async () => {
    const query = vi.fn().mockResolvedValue({ state: 'denied' as const });
    const getCurrentPosition = vi.fn();
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query },
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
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
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    mapHarness.maps[0]?.emit('style.load');

    fireEvent.click(screen.getByRole('button', { name: 'Dùng vị trí của tôi làm điểm xuất phát' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Trình duyệt chưa cho phép truy cập vị trí.',
    );
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('continues when Permissions API query rejects', async () => {
    const getCurrentPosition = vi.fn();
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: vi.fn().mockRejectedValue(new Error('query unavailable')) },
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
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
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    mapHarness.maps[0]?.emit('style.load');

    fireEvent.click(screen.getByRole('button', { name: 'Dùng vị trí của tôi làm điểm xuất phát' }));

    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledOnce());
  });

  it('does not request a location during Strict Mode mount', async () => {
    const getCurrentPosition = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    render(
      <StrictMode>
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
        />
      </StrictMode>,
    );

    await waitFor(() => expect(mapHarness.maps.length).toBeGreaterThan(0));
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('renders the Vietnam fallback before an automatic granted location resolves', async () => {
    let resolvePosition: PositionCallback | undefined;
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      resolvePosition = success;
    });
    const onUserLocationResolved = vi.fn(() => 'HOME_CREATED' as const);
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: vi.fn().mockResolvedValue({ state: 'granted' as const }) },
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });

    render(
      <RouteMap
        autoLocateUser
        fitInitialRoute={false}
        isEditable
        interactionMode={null}
        layoutVersion={0}
        onMapClick={vi.fn()}
        onPointDragEnd={vi.fn()}
        onSelectPoint={vi.fn()}
        onUserLocationResolved={onUserLocationResolved}
        points={[]}
        selectedClientId={null}
      />,
    );

    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    const map = mapHarness.maps[0]!;
    expect(map.options).toMatchObject({ center: [108.2772, 16.0544], zoom: 5.2 });
    expect(onUserLocationResolved).not.toHaveBeenCalled();
    map.emit('style.load');
    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledOnce());
    expect(onUserLocationResolved).not.toHaveBeenCalled();

    resolvePosition?.(createPosition());

    await waitFor(() =>
      expect(onUserLocationResolved).toHaveBeenCalledWith(106.7009, 10.7769, 'AUTO'),
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Đã dùng vị trí hiện tại làm điểm xuất phát.',
    );
    expect(mapHarness.maps).toHaveLength(1);
  });

  it('auto-requests a prompt permission once in Strict Mode', async () => {
    const getCurrentPosition = vi.fn();
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: vi.fn().mockResolvedValue({ state: 'prompt' as const }) },
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });

    render(
      <StrictMode>
        <RouteMap
          autoLocateUser
          fitInitialRoute={false}
          isEditable
          interactionMode={null}
          layoutVersion={0}
          onMapClick={vi.fn()}
          onPointDragEnd={vi.fn()}
          onSelectPoint={vi.fn()}
          points={[]}
          selectedClientId={null}
        />
      </StrictMode>,
    );
    await waitFor(() => expect(mapHarness.maps.length).toBeGreaterThan(0));
    mapHarness.maps.at(-1)?.emit('style.load');

    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledOnce());
  });

  it('does not call geolocation in an insecure context', async () => {
    const getCurrentPosition = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    vi.stubGlobal('isSecureContext', false);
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
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    mapHarness.maps[0]?.emit('style.load');

    fireEvent.click(screen.getByRole('button', { name: 'Dùng vị trí của tôi làm điểm xuất phát' }));

    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Trình duyệt chỉ cho phép dùng vị trí trên kết nối bảo mật.',
    );
  });

  it('prevents duplicate location requests and removes camera animation for reduced motion', async () => {
    let resolvePosition: PositionCallback | undefined;
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      resolvePosition = success;
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        addEventListener: vi.fn(),
        matches: true,
        media: '(prefers-reduced-motion: reduce)',
        onchange: null,
        removeEventListener: vi.fn(),
      })),
    );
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
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    const map = mapHarness.maps[0]!;
    map.emit('style.load');
    const locateButton = await screen.findByRole('button', {
      name: 'Dùng vị trí của tôi làm điểm xuất phát',
    });
    fireEvent.click(locateButton);
    fireEvent.click(locateButton);
    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledOnce());
    expect(locateButton).toBeDisabled();
    expect(locateButton).toHaveAttribute('aria-busy', 'true');
    expect(locateButton).toHaveTextContent('Đang xác định vị trí');

    resolvePosition?.({
      coords: {
        accuracy: 10,
        altitude: null,
        altitudeAccuracy: null,
        heading: null,
        latitude: 16.0544,
        longitude: 108.2772,
        speed: null,
        toJSON: () => ({}),
      },
      timestamp: Date.now(),
      toJSON: () => ({}),
    });
    await waitFor(() =>
      expect(map.easeTo).toHaveBeenCalledWith({
        center: [108.2772, 16.0544],
        duration: 0,
        zoom: 15,
      }),
    );
  });

  it('keeps map-processing failures separate from browser permission failures', async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => success(createPosition()));
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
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
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    const map = mapHarness.maps[0]!;
    map.emit('style.load');
    map.easeTo.mockImplementationOnce(() => {
      throw new Error('camera unavailable');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Dùng vị trí của tôi làm điểm xuất phát' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Đã lấy được vị trí nhưng bản đồ chưa sẵn sàng.',
    );
    expect(screen.getByRole('alert')).not.toHaveTextContent('quyền');
  });

  it('ignores a geolocation callback after the map unmounts', async () => {
    let resolvePosition: PositionCallback | undefined;
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      resolvePosition = success;
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    const { unmount } = render(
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
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    mapHarness.maps[0]?.emit('style.load');
    fireEvent.click(screen.getByRole('button', { name: 'Dùng vị trí của tôi làm điểm xuất phát' }));
    unmount();

    resolvePosition?.(createPosition());

    expect(
      mapHarness.markers.some(
        (marker) => marker.element?.getAttribute('aria-label') === 'Vị trí hiện tại của bạn',
      ),
    ).toBe(false);
  });

  it('distinguishes geolocation timeout from an unavailable device position', async () => {
    let requestCount = 0;
    const getCurrentPosition = vi.fn((_success: PositionCallback, error: PositionErrorCallback) => {
      requestCount += 1;
      const code = requestCount === 1 ? 3 : 2;
      error({
        code,
        message: 'browser detail',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      });
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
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
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    mapHarness.maps[0]?.emit('style.load');
    const locateButton = await screen.findByRole('button', {
      name: 'Dùng vị trí của tôi làm điểm xuất phát',
    });

    fireEvent.click(locateButton);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Quá trình xác định vị trí mất quá nhiều thời gian.',
    );
    fireEvent.click(locateButton);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không thể xác định vị trí hiện tại. Hãy kiểm tra dịch vụ vị trí',
    );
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
    map.emit('style.load');
    await waitFor(() =>
      expect(map.addSource).toHaveBeenCalledWith('flight-plan-route', expect.anything()),
    );
    const layerIds = map.addLayer.mock.calls.map(([layer]) => {
      const candidate = layer as Readonly<{ id?: unknown }>;
      return candidate.id;
    });
    expect(layerIds).toContain('restricted-zone-prohibited-fill');
    expect(layerIds.indexOf('restricted-zone-prohibited-fill')).toBeLessThan(
      layerIds.indexOf('flight-plan-route-line'),
    );
    expect(layerIds.indexOf('flight-plan-route-line')).toBeLessThan(
      layerIds.indexOf('restricted-zone-selected-segment-line'),
    );
    expect(
      map.addLayer.mock.calls
        .filter(([, beforeId]) => beforeId !== undefined)
        .every(([, beforeId]) => beforeId === 'basemap-place-label'),
    ).toBe(true);
    expect(map.options).toMatchObject({
      attributionControl: {},
      center: [108.2772, 16.0544],
      zoom: 5.2,
    });
    await waitFor(() => expect(map.fitBounds).toHaveBeenCalled());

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
        restrictedZones={[
          {
            affectedSegmentIndexes: [0],
            dataQuality: 'DEMO',
            description: null,
            findings: [
              {
                code: 'RESTRICTED_ZONE_INTERSECTION_PROHIBITED',
                distanceMeters: 0,
                isBlocker: true,
                key: 'finding-1',
                location: { latitude: 16.1, longitude: 108.1 },
                recommendation: 'Reroute.',
                relationship: 'INTERSECTION',
                segment: {
                  fromWaypointOrder: 0,
                  fromWaypointType: 'HOME',
                  index: 0,
                  isReturnHome: false,
                  toWaypointOrder: 1,
                  toWaypointType: 'WAYPOINT',
                },
                severity: 'CRITICAL',
              },
            ],
            freshness: {
              fetchedAt: '2030-01-01T00:00:00.000Z',
              importedAt: '2030-01-01T00:00:00.000Z',
              sourceIssuedAt: null,
            },
            geometry: {
              coordinates: [
                [
                  [
                    [108, 16],
                    [108.2, 16],
                    [108.2, 16.2],
                    [108, 16],
                  ],
                ],
              ],
              type: 'MultiPolygon',
            },
            id: 'demo:zone:1',
            name: 'Demo zone',
            severity: 'CRITICAL',
            source: { name: 'Demo', reference: null, version: 1, zoneId: 'zone' },
            type: 'PROHIBITED',
            validity: { from: '2029-01-01T00:00:00.000Z', until: null },
          },
        ]}
        selectedRestrictedZoneFindingKey="finding-1"
        selectedRestrictedZoneId="demo:zone:1"
        selectedClientId="home"
      />,
    );

    await waitFor(() => expect(map.sources.get('flight-plan-route')?.setData).toHaveBeenCalled());
    expect(map.sources.get('restricted-zone-analysis-zones')?.setData).toHaveBeenCalled();
    expect(map.sources.get('restricted-zone-selected-segment')?.setData).toHaveBeenCalled();
    expect(mapHarness.maps).toHaveLength(1);
    await waitFor(() => expect(map.resize).toHaveBeenCalled());
    unmount();
    expect(map.off).toHaveBeenCalledWith('style.load', expect.any(Function));
    expect(map.off).toHaveBeenCalledWith('error', expect.any(Function));
    expect(map.off).toHaveBeenCalledWith('click', expect.any(Function));
    expect(map.off).toHaveBeenCalledWith('moveend', expect.any(Function));
    expect(map.remove).toHaveBeenCalledOnce();
  });

  it('coalesces settled camera events without recreating the map or fetching per move frame', async () => {
    const onViewportChange = vi.fn();
    const view = render(
      <RouteMap
        fitInitialRoute={false}
        isEditable
        interactionMode={null}
        layoutVersion={0}
        onMapClick={vi.fn()}
        onPointDragEnd={vi.fn()}
        onSelectPoint={vi.fn()}
        onViewportChange={onViewportChange}
        points={[]}
        selectedClientId={null}
      />,
    );

    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    const map = mapHarness.maps[0]!;
    map.emit('style.load');
    expect(onViewportChange).toHaveBeenLastCalledWith({
      east: 106.9,
      north: 21.2,
      south: 20.8,
      west: 105.6,
    });
    vi.useFakeTimers();
    for (let index = 0; index < 30; index += 1) map.emit('move');
    for (let index = 0; index < 10; index += 1) map.emit('moveend');
    expect(onViewportChange).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(RESTRICTED_ZONE_VIEWPORT_SETTLE_MS - 1));
    expect(onViewportChange).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(1));
    expect(onViewportChange).toHaveBeenCalledTimes(2);
    expect(map.handlers.get('moveend')?.size).toBe(1);

    for (let index = 0; index < 10; index += 1) {
      view.rerender(
        <RouteMap
          fitInitialRoute={false}
          isEditable
          interactionMode={null}
          layoutVersion={0}
          onMapClick={vi.fn()}
          onPointDragEnd={vi.fn()}
          onSelectPoint={vi.fn()}
          onViewportChange={onViewportChange}
          points={[]}
          selectedClientId={null}
        />,
      );
    }
    expect(map.handlers.get('moveend')?.size).toBe(1);
    expect(mapHarness.maps).toHaveLength(1);
  });

  it('keeps one moveend listener through Strict Mode and removes the same reference on unmount', async () => {
    const onViewportChange = vi.fn();
    const view = render(
      <StrictMode>
        <RouteMap
          fitInitialRoute={false}
          isEditable
          interactionMode={null}
          layoutVersion={0}
          onMapClick={vi.fn()}
          onPointDragEnd={vi.fn()}
          onSelectPoint={vi.fn()}
          onViewportChange={onViewportChange}
          points={[]}
          selectedClientId={null}
        />
      </StrictMode>,
    );

    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    const map = mapHarness.maps[0]!;
    expect(map.handlers.get('moveend')?.size).toBe(1);
    view.unmount();
    expect(map.handlers.get('moveend')?.size ?? 0).toBe(0);
    expect(map.off).toHaveBeenCalledWith('moveend', expect.any(Function));
  });

  it('resizes MapLibre once for a real container size change and ignores duplicate observations', async () => {
    let observerCallback: ResizeObserverCallback = () => undefined;
    class ResizeObserverMock {
      readonly disconnect = vi.fn();
      readonly observe = vi.fn();
      readonly unobserve = vi.fn();

      constructor(callback: ResizeObserverCallback) {
        observerCallback = callback;
      }
    }
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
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

    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    const map = mapHarness.maps[0]!;
    map.emit('style.load');
    await waitFor(() => expect(map.resize).toHaveBeenCalled());
    const resizeCount = map.resize.mock.calls.length;
    Object.defineProperty(map.container, 'clientWidth', { configurable: true, value: 960 });
    Object.defineProperty(map.container, 'clientHeight', { configurable: true, value: 540 });
    act(() => observerCallback([], {} as ResizeObserver));
    expect(map.resize).toHaveBeenCalledTimes(resizeCount + 1);
    act(() => observerCallback([], {} as ResizeObserver));
    expect(map.resize).toHaveBeenCalledTimes(resizeCount + 1);
  });

  it('does not redraw restricted zones or recreate sources when only waypoints change', async () => {
    const restrictedZones = [] as const;
    const props = {
      fitInitialRoute: false,
      interactionMode: null,
      isEditable: true,
      layoutVersion: 0,
      onMapClick: vi.fn(),
      onPointDragEnd: vi.fn(),
      onSelectPoint: vi.fn(),
      restrictedZones,
      selectedClientId: null,
    } as const;
    const view = render(<RouteMap {...props} points={[]} />);
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    const map = mapHarness.maps[0]!;
    map.emit('style.load');
    const zoneSource = map.sources.get('restricted-zone-analysis-zones')!;
    await waitFor(() => expect(zoneSource.setData).toHaveBeenCalled());
    const setDataCount = zoneSource.setData.mock.calls.length;
    const sourceCount = map.addSource.mock.calls.length;
    const layerCount = map.addLayer.mock.calls.length;

    view.rerender(
      <RouteMap
        {...props}
        points={[{ clientId: 'home', latitude: 21.02, longitude: 105.84, type: 'HOME' }]}
      />,
    );

    expect(zoneSource.setData).toHaveBeenCalledTimes(setDataCount);
    expect(map.addSource).toHaveBeenCalledTimes(sourceCount);
    expect(map.addLayer).toHaveBeenCalledTimes(layerCount);
    expect(mapHarness.maps).toHaveLength(1);
  });

  it('skips the main restricted-zone source when a new array has the same data version', async () => {
    const props = {
      fitInitialRoute: false,
      interactionMode: null,
      isEditable: true,
      layoutVersion: 0,
      onMapClick: vi.fn(),
      onPointDragEnd: vi.fn(),
      onSelectPoint: vi.fn(),
      points: [],
      restrictedZoneDataVersion: 'map-v1',
      selectedClientId: null,
    } as const;
    const view = render(<RouteMap {...props} restrictedZones={[]} />);
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    const map = mapHarness.maps[0]!;
    map.emit('style.load');
    const zoneSource = map.sources.get('restricted-zone-analysis-zones')!;
    await waitFor(() => expect(zoneSource.setData).toHaveBeenCalledOnce());

    view.rerender(<RouteMap {...props} restrictedZones={[]} />);
    expect(zoneSource.setData).toHaveBeenCalledOnce();

    view.rerender(<RouteMap {...props} restrictedZoneDataVersion="map-v2" restrictedZones={[]} />);
    await waitFor(() => expect(zoneSource.setData).toHaveBeenCalledTimes(2));
    expect(mapHarness.maps).toHaveLength(1);
  });

  it('distinguishes restricted-zone loading, empty, and degraded states with retry', async () => {
    const onRetryRestrictedZones = vi.fn();
    const props = {
      fitInitialRoute: false,
      interactionMode: null,
      isEditable: true,
      layoutVersion: 0,
      onMapClick: vi.fn(),
      onPointDragEnd: vi.fn(),
      onRetryRestrictedZones,
      onSelectPoint: vi.fn(),
      points: [],
      selectedClientId: null,
    } as const;
    const view = render(<RouteMap {...props} restrictedZoneDataState="LOADING" />);

    expect(screen.getByText('Đang tải khu vực hạn chế...')).toBeInTheDocument();
    view.rerender(<RouteMap {...props} restrictedZoneDataState="EMPTY" />);
    expect(
      screen.getByText(/Không có khu vực hạn chế đang áp dụng trong vùng bản đồ này/),
    ).toBeInTheDocument();
    view.rerender(<RouteMap {...props} restrictedZoneDataState="ERROR" />);
    expect(screen.getByRole('alert')).toHaveTextContent('dữ liệu chưa đầy đủ');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onRetryRestrictedZones).toHaveBeenCalledOnce();
  });

  it('keeps route editing available and retries after a MapLibre load failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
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
        'Không thể khởi tạo bản đồ tương tác. Bạn vẫn có thể nhập tọa độ thủ công hoặc thử lại.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử tải lại bản đồ' }));
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
  });

  it('prioritizes a configured style and falls back to the detailed public style', async () => {
    vi.stubEnv('NEXT_PUBLIC_MAP_STYLE_URL', ' https://maps.example.test/style.json ');
    const first = render(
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
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    expect(mapHarness.maps[0]?.options.style).toBe('https://maps.example.test/style.json');
    first.unmount();

    vi.stubEnv('NEXT_PUBLIC_MAP_STYLE_URL', '');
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
    await waitFor(() => expect(mapHarness.maps).toHaveLength(2));
    expect(mapHarness.maps[1]?.options.style).toBe('https://tiles.openfreemap.org/styles/liberty');
  });

  it('adds route data only after style load and remains idempotent for repeated style events', async () => {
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
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    const map = mapHarness.maps[0]!;
    expect(map.addSource).not.toHaveBeenCalled();

    map.emit('style.load');
    await waitFor(() => expect(map.addSource).toHaveBeenCalled());
    const sourceCount = map.addSource.mock.calls.length;
    const layerCount = map.addLayer.mock.calls.length;

    map.emit('style.load');
    expect(map.addSource).toHaveBeenCalledTimes(sourceCount);
    expect(map.addLayer).toHaveBeenCalledTimes(layerCount);
  });

  it('centers a single Home point and lets map clicks mutate only in an active add mode', async () => {
    const onMapClick = vi.fn();
    const { rerender } = render(
      <RouteMap
        fitInitialRoute
        isEditable
        interactionMode={null}
        layoutVersion={0}
        onMapClick={onMapClick}
        onPointDragEnd={vi.fn()}
        onSelectPoint={vi.fn()}
        points={[{ clientId: 'home', latitude: 10.78, longitude: 106.7, type: 'HOME' }]}
        selectedClientId={null}
      />,
    );
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    const map = mapHarness.maps[0]!;
    map.emit('style.load');
    await waitFor(() =>
      expect(map.easeTo).toHaveBeenCalledWith({
        center: [106.7, 10.78],
        duration: 0,
        zoom: 13,
      }),
    );

    map.emit('click', { lngLat: { lat: 10.79, lng: 106.71 } });
    expect(onMapClick).not.toHaveBeenCalled();
    rerender(
      <RouteMap
        fitInitialRoute
        isEditable
        interactionMode="ADD_WAYPOINT"
        layoutVersion={0}
        onMapClick={onMapClick}
        onPointDragEnd={vi.fn()}
        onSelectPoint={vi.fn()}
        points={[{ clientId: 'home', latitude: 10.78, longitude: 106.7, type: 'HOME' }]}
        selectedClientId={null}
      />,
    );
    map.emit('click', { lngLat: { lat: 10.79, lng: 106.71 } });
    expect(onMapClick).toHaveBeenCalledWith(106.71, 10.79);
  });

  it('updates a waypoint from a draggable marker without recreating the map', async () => {
    const onPointDragEnd = vi.fn();
    render(
      <RouteMap
        fitInitialRoute={false}
        isEditable
        interactionMode={null}
        layoutVersion={0}
        onMapClick={vi.fn()}
        onPointDragEnd={onPointDragEnd}
        onSelectPoint={vi.fn()}
        points={[
          { clientId: 'home', latitude: 16, longitude: 108, type: 'HOME' },
          { clientId: 'waypoint-1', latitude: 16.1, longitude: 108.1, type: 'WAYPOINT' },
        ]}
        selectedClientId={null}
      />,
    );
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    mapHarness.maps[0]?.emit('style.load');
    await waitFor(() => expect(mapHarness.markers).toHaveLength(2));
    mapHarness.markers[1]?.emit('dragend');
    expect(onPointDragEnd).toHaveBeenCalledWith('waypoint-1', 108, 16);
    expect(mapHarness.maps).toHaveLength(1);
  });

  it('shows a safe style error and preserves the current draft markers', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <RouteMap
        fitInitialRoute={false}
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
        selectedClientId="waypoint-1"
      />,
    );
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    mapHarness.maps[0]?.emit('error', new Error('provider URL with sensitive query'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không thể tải bản đồ nền. Bạn vẫn có thể nhập tọa độ thủ công hoặc thử lại.',
    );
    expect(mapHarness.markers).toHaveLength(0);
    expect(console.error).toHaveBeenCalledWith('[SKYROUTE_BASEMAP_ERROR]', { kind: 'STYLE' });

    fireEvent.click(screen.getByRole('button', { name: 'Thử tải lại bản đồ' }));
    await waitFor(() => expect(mapHarness.maps).toHaveLength(2));
    mapHarness.maps[1]?.emit('style.load');
    await waitFor(() => expect(mapHarness.markers).toHaveLength(2));
  });

  it('adds selectable weather markers without recreating the map', async () => {
    const onSelectWeatherSample = vi.fn();
    const { rerender } = render(
      <RouteMap
        fitInitialRoute={false}
        isEditable
        interactionMode={null}
        layoutVersion={0}
        onMapClick={vi.fn()}
        onPointDragEnd={vi.fn()}
        onSelectPoint={vi.fn()}
        onSelectWeatherSample={onSelectWeatherSample}
        points={[]}
        selectedClientId={null}
        selectedWeatherSampleKey="weather-home"
        weatherSamples={[
          {
            latitude: 16,
            longitude: 108,
            sampleKey: 'weather-home',
            windDirectionDegrees: 45,
            windSpeedMetersPerSecond: 5,
          },
        ]}
      />,
    );

    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    mapHarness.maps[0]?.emit('style.load');
    await waitFor(() => {
      const weatherMarker = mapHarness.markers.find((candidate) =>
        candidate.element?.getAttribute('aria-label')?.startsWith('Mẫu thời tiết:'),
      );
      expect(weatherMarker).toBeDefined();
    });
    const marker = mapHarness.markers.find((candidate) =>
      candidate.element?.getAttribute('aria-label')?.startsWith('Mẫu thời tiết:'),
    );
    if (marker === undefined) throw new Error('Expected weather marker');
    fireEvent.click(marker.element as HTMLButtonElement);
    expect(onSelectWeatherSample).toHaveBeenCalledWith('weather-home');
    expect(mapHarness.maps[0]?.easeTo).toHaveBeenCalled();

    rerender(
      <RouteMap
        fitInitialRoute={false}
        isEditable
        interactionMode={null}
        layoutVersion={1}
        onMapClick={vi.fn()}
        onPointDragEnd={vi.fn()}
        onSelectPoint={vi.fn()}
        onSelectWeatherSample={onSelectWeatherSample}
        points={[]}
        selectedClientId={null}
        selectedWeatherSampleKey="weather-home"
        weatherSamples={[
          {
            latitude: 16.1,
            longitude: 108.1,
            sampleKey: 'weather-home',
            windDirectionDegrees: null,
            windSpeedMetersPerSecond: null,
          },
        ]}
      />,
    );
    expect(mapHarness.maps).toHaveLength(1);
  });

  it('focuses a selected battery timeline location without recreating the map', async () => {
    const onSelectBatteryTimeline = vi.fn();
    const { rerender } = render(
      <RouteMap
        fitInitialRoute={false}
        isEditable
        interactionMode={null}
        layoutVersion={0}
        onMapClick={vi.fn()}
        onPointDragEnd={vi.fn()}
        onSelectBatteryTimeline={onSelectBatteryTimeline}
        onSelectPoint={vi.fn()}
        points={[]}
        selectedBatteryLocation={{
          latitude: 16,
          longitude: 108,
          segmentType: 'RETURN_HOME',
          timelineKey: 'battery-return-home',
        }}
        selectedClientId={null}
      />,
    );

    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    mapHarness.maps[0]?.emit('style.load');
    const marker = await waitFor(() => {
      const candidate = mapHarness.markers.find(
        (record) =>
          record.element?.getAttribute('aria-label') ===
          'Sự kiện dòng thời gian pin đã chọn trên chặng quay về',
      );
      expect(candidate).toBeDefined();
      return candidate;
    });
    if (marker === undefined) throw new Error('Expected a Battery Timeline marker.');
    fireEvent.click(marker.element as HTMLButtonElement);
    expect(onSelectBatteryTimeline).toHaveBeenCalledWith('battery-return-home');
    expect(mapHarness.maps[0]?.easeTo).toHaveBeenCalled();

    rerender(
      <RouteMap
        fitInitialRoute={false}
        isEditable
        interactionMode={null}
        layoutVersion={1}
        onMapClick={vi.fn()}
        onPointDragEnd={vi.fn()}
        onSelectBatteryTimeline={onSelectBatteryTimeline}
        onSelectPoint={vi.fn()}
        points={[]}
        selectedBatteryLocation={{
          latitude: 16.01,
          longitude: 108.01,
          segmentType: 'OUTBOUND',
          timelineKey: 'battery-waypoint-1',
        }}
        selectedClientId={null}
      />,
    );
    expect(mapHarness.maps).toHaveLength(1);
  });

  it('previews a searched place without changing route data or recreating the map', async () => {
    const { rerender } = render(
      <RouteMap
        fitInitialRoute={false}
        isEditable
        interactionMode={null}
        layoutVersion={0}
        onMapClick={vi.fn()}
        onPointDragEnd={vi.fn()}
        onSelectPoint={vi.fn()}
        points={[]}
        searchPreview={{
          id: 'maptiler:place.danang',
          label: 'Đà Nẵng',
          latitude: 16.0544,
          longitude: 108.2022,
        }}
        selectedClientId={null}
      />,
    );
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
    const map = mapHarness.maps[0];
    map?.emit('style.load');
    await waitFor(() =>
      expect(
        mapHarness.markers.find(
          (marker) => marker.element?.dataset.testid === 'route-search-preview-marker',
        ),
      ).toBeDefined(),
    );
    const routeSourceCallsBefore = map?.getSource(routeSourceId)?.setData.mock.calls.length;
    expect(map?.easeTo).toHaveBeenCalledWith(
      expect.objectContaining({ center: [108.2022, 16.0544], zoom: 14 }),
    );

    rerender(
      <RouteMap
        fitInitialRoute={false}
        isEditable
        interactionMode={null}
        layoutVersion={0}
        onMapClick={vi.fn()}
        onPointDragEnd={vi.fn()}
        onSelectPoint={vi.fn()}
        points={[]}
        searchPreview={null}
        selectedClientId={null}
      />,
    );
    const previewMarker = mapHarness.markers.find(
      (marker) => marker.element?.dataset.testid === 'route-search-preview-marker',
    );
    expect(previewMarker?.remove).toHaveBeenCalledOnce();
    expect(mapHarness.maps).toHaveLength(1);
    expect(map?.getSource(routeSourceId)?.setData.mock.calls.length).toBe(routeSourceCallsBefore);
  });
});
