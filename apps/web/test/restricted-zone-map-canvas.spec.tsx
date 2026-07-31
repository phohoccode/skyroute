import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RestrictedZoneGeometry } from '@web/features/admin/api/admin-api';
import { AdminDialog } from '@web/features/admin/components/admin-ui';
import { RestrictedZoneMapCanvas } from '@web/features/admin/components/restricted-zone-map-canvas';

type EventHandler = (...arguments_: unknown[]) => void;

const mocks = vi.hoisted(() => {
  class MapMock {
    public static instances: MapMock[] = [];

    public readonly addControl = vi.fn();
    public readonly addLayer = vi.fn((layer: { id: string }) => {
      this.layers.add(layer.id);
    });
    public readonly addSource = vi.fn((id: string, source: { data: unknown }) => {
      this.sources.set(id, {
        data: source.data,
        setData: vi.fn((data: unknown) => {
          const record = this.sources.get(id);
          if (record) record.data = data;
        }),
      });
    });
    public readonly canvas = document.createElement('canvas');
    public readonly dragPan = { enable: vi.fn() };
    public readonly easeTo = vi.fn();
    public readonly fitBounds = vi.fn();
    public readonly getCanvas = vi.fn(() => this.canvas);
    public readonly getLayer = vi.fn((id: string) => (this.layers.has(id) ? { id } : undefined));
    public readonly getSource = vi.fn((id: string) => this.sources.get(id));
    public readonly getZoom = vi.fn(() => 8);
    public readonly layers = new Set<string>();
    public readonly off = vi.fn((event: string, handler: EventHandler) => {
      this.handlers.get(event)?.delete(handler);
    });
    public readonly on = vi.fn((event: string, handler: EventHandler) => {
      const handlers = this.handlers.get(event) ?? new Set<EventHandler>();
      handlers.add(handler);
      this.handlers.set(event, handlers);
    });
    public readonly once = vi.fn((event: string, handler: EventHandler) => {
      const onceHandler: EventHandler = (...arguments_) => {
        this.off(event, onceHandler);
        handler(...arguments_);
      };
      this.on(event, onceHandler);
    });
    public readonly options: Record<string, unknown>;
    public readonly remove = vi.fn();
    public readonly resize = vi.fn();
    public readonly sources = new Map<
      string,
      { data: unknown; setData: ReturnType<typeof vi.fn> }
    >();

    private readonly handlers = new Map<string, Set<EventHandler>>();
    private loadedValue = false;

    public constructor(options: Record<string, unknown>) {
      this.options = options;
      MapMock.instances.push(this);
    }

    public emit(event: string, ...arguments_: unknown[]): void {
      if (event === 'load') this.loadedValue = true;
      for (const handler of [...(this.handlers.get(event) ?? [])]) handler(...arguments_);
    }

    public loaded(): boolean {
      return this.loadedValue;
    }
  }

  class TerraDrawMock {
    public static instances: TerraDrawMock[] = [];

    public readonly addFeatures = vi.fn();
    public readonly getFeatureId = vi.fn(() => `feature-${String(this.featureId++)}`);
    public readonly getFeaturesAtPointerEvent = vi.fn(() => []);
    public readonly getSnapshot = vi.fn(() => []);
    public readonly getSnapshotFeature = vi.fn();
    public readonly on = vi.fn();
    public readonly removeFeatures = vi.fn();
    public readonly selectFeature = vi.fn();
    public readonly setMode = vi.fn();
    public readonly start = vi.fn();
    public readonly stop = vi.fn();
    public readonly updateFeatureProperties = vi.fn();

    private featureId = 1;

    public constructor() {
      TerraDrawMock.instances.push(this);
    }
  }

  class ResizeObserverMock {
    public static instances: ResizeObserverMock[] = [];

    public readonly disconnect = vi.fn();
    public readonly observe = vi.fn();

    public constructor(public readonly callback: ResizeObserverCallback) {
      ResizeObserverMock.instances.push(this);
    }
  }

  return { MapMock, ResizeObserverMock, TerraDrawMock };
});

vi.mock('@web/features/flight-plans/components/maplibre-loader', () => ({
  loadMapLibre: vi.fn(async () => ({
    Map: mocks.MapMock,
    NavigationControl: class NavigationControl {},
  })),
}));

vi.mock('terra-draw', () => ({
  TerraDraw: mocks.TerraDrawMock,
  TerraDrawPolygonMode: class TerraDrawPolygonMode {},
  TerraDrawSelectMode: class TerraDrawSelectMode {},
  ValidateNotSelfIntersecting: vi.fn(),
}));

vi.mock('terra-draw-maplibre-gl-adapter', () => ({
  TerraDrawMapLibreGLAdapter: class TerraDrawMapLibreGLAdapter {},
}));

const polygon: RestrictedZoneGeometry = {
  type: 'Polygon',
  coordinates: [
    [
      [106.68, 10.77],
      [106.72, 10.77],
      [106.7, 10.81],
      [106.68, 10.77],
    ],
  ],
};

const multiPolygon: RestrictedZoneGeometry = {
  type: 'MultiPolygon',
  coordinates: [
    polygon.coordinates,
    [
      [
        [107.1, 11.1],
        [107.2, 11.1],
        [107.15, 11.2],
        [107.1, 11.1],
      ],
    ],
  ],
};

function CreateDialogHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} type="button">
        Mở trình tạo
      </button>
      {open ? (
        <AdminDialog
          bodyClassName="overflow-hidden p-0"
          close={() => setOpen(false)}
          description="Tạo bản nháp kiểm thử"
          size="geometry-editor"
          title="Tạo bản nháp khu vực hạn chế"
        >
          <div className="h-full min-h-0">
            <RestrictedZoneMapCanvas geometry={null} readOnly={false} />
          </div>
        </AdminDialog>
      ) : null}
    </>
  );
}

describe('RestrictedZoneMapCanvas lifecycle', () => {
  const animationFrames = new Map<number, FrameRequestCallback>();
  let nextAnimationFrame = 1;

  beforeEach(() => {
    mocks.MapMock.instances.length = 0;
    mocks.ResizeObserverMock.instances.length = 0;
    mocks.TerraDrawMock.instances.length = 0;
    animationFrames.clear();
    nextAnimationFrame = 1;
    vi.stubGlobal('ResizeObserver', mocks.ResizeObserverMock);
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: FrameRequestCallback) => {
        const id = nextAnimationFrame++;
        animationFrames.set(id, callback);
        return id;
      }),
    );
    vi.stubGlobal(
      'cancelAnimationFrame',
      vi.fn((id: number) => {
        animationFrames.delete(id);
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function currentMap(): Promise<InstanceType<typeof mocks.MapMock>> {
    await waitFor(() => expect(mocks.MapMock.instances).toHaveLength(1));
    return mocks.MapMock.instances[0]!;
  }

  it('initializes and cleans up a fresh map each time the create dialog opens', async () => {
    render(<CreateDialogHarness />);
    expect(mocks.MapMock.instances).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Mở trình tạo' }));
    const firstMap = await currentMap();
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(firstMap.options).toMatchObject({
      attributionControl: {},
      style: 'https://tiles.openfreemap.org/styles/liberty',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    await waitFor(() => expect(firstMap.remove).toHaveBeenCalledOnce());

    fireEvent.click(screen.getByRole('button', { name: 'Mở trình tạo' }));
    await waitFor(() => expect(mocks.MapMock.instances).toHaveLength(2));
    expect(mocks.MapMock.instances[1]).not.toBe(firstMap);
  });

  it('observes and resizes the dialog container before style load, then starts drawing', async () => {
    render(<RestrictedZoneMapCanvas geometry={null} readOnly={false} />);
    const map = await currentMap();
    const observer = mocks.ResizeObserverMock.instances[0]!;

    expect(observer.observe).toHaveBeenCalledWith(
      screen.getByRole('application', { name: 'Trình chỉnh sửa đa giác khu vực hạn chế' }),
    );
    expect(map.addSource).not.toHaveBeenCalled();
    expect(mocks.TerraDrawMock.instances).toHaveLength(0);

    act(() => {
      observer.callback([], observer as unknown as ResizeObserver);
      for (const [id, callback] of animationFrames) {
        animationFrames.delete(id);
        callback(0);
      }
    });
    expect(map.resize).toHaveBeenCalledTimes(2);

    act(() => map.emit('load'));
    await waitFor(() => expect(mocks.TerraDrawMock.instances).toHaveLength(1));

    expect(map.addSource).toHaveBeenCalledTimes(1);
    expect(map.addLayer).toHaveBeenCalledTimes(2);
    expect(mocks.TerraDrawMock.instances[0]!.start).toHaveBeenCalledOnce();
    expect(map.resize).toHaveBeenCalledTimes(3);
  });

  it('cleans up map, draw, observer and creates a fresh instance after reopen', async () => {
    const firstRender = render(<RestrictedZoneMapCanvas geometry={polygon} readOnly={false} />);
    const firstMap = await currentMap();
    act(() => firstMap.emit('load'));
    await waitFor(() => expect(mocks.TerraDrawMock.instances).toHaveLength(1));
    const firstDraw = mocks.TerraDrawMock.instances[0]!;
    const firstObserver = mocks.ResizeObserverMock.instances[0]!;

    firstRender.unmount();
    expect(firstObserver.disconnect).toHaveBeenCalledOnce();
    expect(firstDraw.stop).toHaveBeenCalledOnce();
    expect(firstMap.remove).toHaveBeenCalledOnce();

    render(<RestrictedZoneMapCanvas geometry={polygon} readOnly={false} />);
    await waitFor(() => expect(mocks.MapMock.instances).toHaveLength(2));
    expect(mocks.MapMock.instances[1]).not.toBe(firstMap);
  });

  it.each([
    ['Polygon', polygon, 1],
    ['MultiPolygon', multiPolygon, 2],
  ])(
    'loads and fits read-only %s geometry after style load',
    async (_type, geometry, featureCount) => {
      render(<RestrictedZoneMapCanvas geometry={geometry} readOnly />);
      const map = await currentMap();

      expect(map.addSource).not.toHaveBeenCalled();
      act(() => map.emit('load'));
      await waitFor(() => expect(map.fitBounds).toHaveBeenCalledOnce());

      const source = map.sources.get('admin-restricted-zone-static-geometry');
      expect(source?.data).toMatchObject({
        type: 'FeatureCollection',
        features: expect.arrayContaining([
          expect.objectContaining({ geometry: expect.objectContaining({ type: 'Polygon' }) }),
        ]),
      });
      expect((source?.data as GeoJSON.FeatureCollection).features).toHaveLength(featureCount);
      expect(mocks.TerraDrawMock.instances).toHaveLength(0);
    },
  );

  it('surfaces map errors without changing the current draft geometry', async () => {
    const onChange = vi.fn();
    render(
      <RestrictedZoneMapCanvas geometry={multiPolygon} onChange={onChange} readOnly={false} />,
    );
    const map = await currentMap();
    act(() => map.emit('error', new Error('style failed')));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Không thể tải đầy đủ nền bản đồ. Hình học vẫn được giữ trong biểu mẫu.',
    );
    expect(screen.getByRole('button', { name: 'Thử tải lại bản đồ' })).toBeEnabled();
    expect(onChange).not.toHaveBeenCalled();
  });
});
