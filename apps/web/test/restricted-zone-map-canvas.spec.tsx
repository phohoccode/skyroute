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
    public readonly dragPan = {
      disable: vi.fn(() => {
        this.dragPanEnabled = false;
      }),
      enable: vi.fn(() => {
        this.dragPanEnabled = true;
      }),
      isEnabled: vi.fn(() => this.dragPanEnabled),
    };
    public readonly easeTo = vi.fn();
    public readonly fitBounds = vi.fn();
    public readonly getCanvas = vi.fn(() => this.canvas);
    public readonly getLayer = vi.fn((id: string) => (this.layers.has(id) ? { id } : undefined));
    public readonly getCenter = vi.fn(() => ({ lat: 10.78, lng: 106.7 }));
    public readonly getSource = vi.fn((id: string) => this.sources.get(id));
    public readonly getStyle = vi.fn(() => ({ layers: [] }));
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
    public readonly setPaintProperty = vi.fn();
    public readonly project = vi.fn(([longitude, latitude]: readonly [number, number]) => ({
      x: (longitude - 106) * 10_000,
      y: (latitude - 10) * 10_000,
    }));
    public readonly queryRenderedFeatures = vi.fn(() => []);
    public readonly sources = new Map<
      string,
      { data: unknown; setData: ReturnType<typeof vi.fn> }
    >();

    private readonly handlers = new Map<string, Set<EventHandler>>();
    private dragPanEnabled = true;
    private loadedValue = false;

    public constructor(options: Record<string, unknown>) {
      this.options = options;
      const captures = new Set<number>();
      this.canvas.setPointerCapture = vi.fn((pointerId: number) => captures.add(pointerId));
      this.canvas.releasePointerCapture = vi.fn((pointerId: number) => captures.delete(pointerId));
      this.canvas.hasPointerCapture = vi.fn((pointerId: number) => captures.has(pointerId));
      MapMock.instances.push(this);
    }

    public emit(event: string, ...arguments_: unknown[]): void {
      if (event === 'load') this.loadedValue = true;
      for (const handler of [...(this.handlers.get(event) ?? [])]) handler(...arguments_);
    }

    public loaded(): boolean {
      return this.loadedValue;
    }

    public readonly unproject = vi.fn(([x, y]: readonly [number, number]) => ({
      lat: y / 10_000 + 10,
      lng: x / 10_000 + 106,
    }));
  }

  class TerraDrawMock {
    public static instances: TerraDrawMock[] = [];

    public readonly addFeatures = vi.fn((features: Record<string, unknown>[]) => {
      this.features.push(...features.map((feature) => structuredClone(feature)));
    });
    public readonly deselectFeature = vi.fn((id: string | number) => {
      const feature = this.features.find((candidate) => candidate.id === id);
      if (feature?.properties && typeof feature.properties === 'object') {
        (feature.properties as Record<string, unknown>).selected = false;
      }
    });
    public readonly getFeatureId = vi.fn(() => `feature-${String(this.featureId++)}`);
    public readonly getFeaturesAtPointerEvent = vi.fn(() => []);
    public readonly getSnapshot = vi.fn(() => this.features);
    public readonly getSnapshotFeature = vi.fn((id: string | number) =>
      this.features.find((feature) => feature.id === id),
    );
    public readonly on = vi.fn((event: string, handler: EventHandler) => {
      const handlers = this.handlers.get(event) ?? new Set<EventHandler>();
      handlers.add(handler);
      this.handlers.set(event, handlers);
    });
    public readonly options: Record<string, unknown>;
    public readonly removeFeatures = vi.fn((ids: (string | number)[]) => {
      this.features = this.features.filter((feature) => !ids.includes(feature.id as string));
    });
    public readonly selectFeature = vi.fn((id: string | number) => {
      const feature = this.features.find((candidate) => candidate.id === id);
      if (feature?.properties && typeof feature.properties === 'object') {
        (feature.properties as Record<string, unknown>).selected = true;
      }
    });
    public readonly setMode = vi.fn();
    public readonly start = vi.fn();
    public readonly stop = vi.fn();
    public readonly updateFeatureGeometry = vi.fn(
      (id: string | number, geometry: Record<string, unknown>) => {
        const feature = this.features.find((candidate) => candidate.id === id);
        if (feature) feature.geometry = structuredClone(geometry);
      },
    );
    public readonly updateFeatureProperties = vi.fn(
      (id: string | number, properties: Record<string, unknown>) => {
        const feature = this.features.find((candidate) => candidate.id === id);
        if (feature) {
          feature.properties = {
            ...(feature.properties as Record<string, unknown>),
            ...properties,
          };
        }
      },
    );

    private features: Record<string, unknown>[] = [];
    private featureId = 1;
    private readonly handlers = new Map<string, Set<EventHandler>>();

    public constructor(options: Record<string, unknown>) {
      this.options = options;
      TerraDrawMock.instances.push(this);
    }
  }

  class TerraDrawSelectModeMock {
    public static instances: TerraDrawSelectModeMock[] = [];

    public constructor(public readonly options: Record<string, unknown>) {
      TerraDrawSelectModeMock.instances.push(this);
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

  return { MapMock, ResizeObserverMock, TerraDrawMock, TerraDrawSelectModeMock };
});

vi.mock('@web/lib/map/maplibre-loader', () => ({
  loadMapLibre: vi.fn(async () => ({
    Map: mocks.MapMock,
    NavigationControl: class NavigationControl {},
  })),
}));

vi.mock('terra-draw', () => ({
  TerraDraw: mocks.TerraDrawMock,
  TerraDrawPolygonMode: class TerraDrawPolygonMode {},
  TerraDrawSelectMode: mocks.TerraDrawSelectModeMock,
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

const polygonWithHole: RestrictedZoneGeometry = {
  type: 'Polygon',
  coordinates: [
    [
      [106.6, 10.7],
      [106.8, 10.7],
      [106.8, 10.9],
      [106.6, 10.9],
      [106.6, 10.7],
    ],
    [
      [106.68, 10.78],
      [106.72, 10.78],
      [106.72, 10.82],
      [106.68, 10.82],
      [106.68, 10.78],
    ],
  ],
};

const smallPolygon: RestrictedZoneGeometry = {
  type: 'Polygon',
  coordinates: [
    [
      [106.68, 10.77],
      [106.684, 10.77],
      [106.684, 10.774],
      [106.68, 10.774],
      [106.68, 10.77],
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
    mocks.TerraDrawSelectModeMock.instances.length = 0;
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

  async function loadEditableMap(): Promise<{
    draw: InstanceType<typeof mocks.TerraDrawMock>;
    map: InstanceType<typeof mocks.MapMock>;
  }> {
    const map = await currentMap();
    act(() => map.emit('load'));
    await waitFor(() => expect(mocks.TerraDrawMock.instances).toHaveLength(1));
    return { draw: mocks.TerraDrawMock.instances[0]!, map };
  }

  function pointerAt(
    map: InstanceType<typeof mocks.MapMock>,
    type: 'pointercancel' | 'pointerdown' | 'pointermove' | 'pointerup',
    coordinate: readonly [number, number],
  ): void {
    const point = map.project(coordinate);
    const event = {
      clientX: point.x,
      clientY: point.y,
      pointerId: 7,
    };
    if (type === 'pointerdown') fireEvent.pointerDown(map.canvas, event);
    else if (type === 'pointermove') fireEvent.pointerMove(map.canvas, event);
    else if (type === 'pointerup') fireEvent.pointerUp(map.canvas, event);
    else fireEvent.pointerCancel(map.canvas, event);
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

  it('configures Terra Draw for vertex editing while owning whole-feature drag', async () => {
    render(<RestrictedZoneMapCanvas geometry={polygon} mode="edit" readOnly={false} />);
    await loadEditableMap();

    expect(mocks.TerraDrawSelectModeMock.instances[0]?.options).toMatchObject({
      flags: {
        polygon: {
          feature: {
            coordinates: { deletable: false, draggable: true, midpoints: { draggable: true } },
            draggable: false,
            selfIntersectable: false,
          },
        },
      },
    });
  });

  it('selects and drags a polygon fill without panning, then commits exactly once', async () => {
    const onChange = vi.fn();
    const onSelectPolygon = vi.fn();
    render(
      <RestrictedZoneMapCanvas
        geometry={polygon}
        mode="edit"
        onChange={onChange}
        onSelectPolygon={onSelectPolygon}
        readOnly={false}
      />,
    );
    const { draw, map } = await loadEditableMap();

    const centerBefore = map.getCenter();
    const addCountBeforeDrag = draw.addFeatures.mock.calls.length;
    const removeCountBeforeDrag = draw.removeFeatures.mock.calls.length;
    pointerAt(map, 'pointerdown', [106.7, 10.79]);
    pointerAt(map, 'pointermove', [106.7100000123, 10.8000000456]);
    expect(onChange).not.toHaveBeenCalled();
    expect(draw.addFeatures).toHaveBeenCalledTimes(addCountBeforeDrag);
    expect(draw.removeFeatures).toHaveBeenCalledTimes(removeCountBeforeDrag);
    pointerAt(map, 'pointerup', [106.7100000123, 10.8000000456]);

    expect(onSelectPolygon).toHaveBeenCalledWith(0);
    expect(map.dragPan.disable).toHaveBeenCalledOnce();
    expect(map.dragPan.enable).toHaveBeenCalledOnce();
    expect(map.getCenter()).toEqual(centerBefore);
    expect(draw.updateFeatureGeometry).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledOnce();
    const [next, change] = onChange.mock.calls[0] as [RestrictedZoneGeometry, unknown];
    expect(next.type).toBe('Polygon');
    if (next.type !== 'Polygon') throw new Error('Expected Polygon');
    expect(next.coordinates[0]?.[0]?.[0]).toBeCloseTo(106.69);
    expect(next.coordinates[0]?.[0]?.[1]).toBeCloseTo(10.78);
    expect(next.coordinates[0]?.[0]).toEqual(next.coordinates[0]?.at(-1));
    expect(next.coordinates.flat(2).every(Number.isFinite)).toBe(true);
    expect(next.coordinates.flat(2).every((value) => value === Number(value.toFixed(7)))).toBe(
      true,
    );
    for (const [index, coordinate] of next.coordinates[0]!.entries()) {
      expect(coordinate[0] - polygon.coordinates[0]![index]![0]).toBeCloseTo(0.01);
      expect(coordinate[1] - polygon.coordinates[0]![index]![1]).toBeCloseTo(0.01);
    }
    expect(change).toEqual({
      commit: true,
      previousGeometry: polygon,
      source: 'map-drag-feature',
    });
  });

  it('keeps a draggable fill target in a small polygon between rendered handles', async () => {
    const onChange = vi.fn();
    render(
      <RestrictedZoneMapCanvas
        geometry={smallPolygon}
        mode="edit"
        onChange={onChange}
        readOnly={false}
      />,
    );
    const { map } = await loadEditableMap();

    // The center is 20 px from each midpoint. The former 24 px proximity heuristic
    // incorrectly classified this entire fill as a handle and never started feature drag.
    pointerAt(map, 'pointerdown', [106.682, 10.772]);
    pointerAt(map, 'pointermove', [106.683, 10.773]);
    pointerAt(map, 'pointerup', [106.683, 10.773]);

    expect(map.dragPan.disable).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledOnce();
    const next = onChange.mock.calls[0]?.[0] as RestrictedZoneGeometry;
    expect(next.coordinates[0]?.[0]?.[0]).toBeCloseTo(106.681);
    expect(next.coordinates[0]?.[0]?.[1]).toBeCloseTo(10.771);
  });

  it('moves a polygon with holes as one component and preserves every ring', async () => {
    const onChange = vi.fn();
    render(
      <RestrictedZoneMapCanvas
        geometry={polygonWithHole}
        mode="edit"
        onChange={onChange}
        readOnly={false}
      />,
    );
    const { draw, map } = await loadEditableMap();

    expect(draw.getSnapshot()).toHaveLength(0);
    pointerAt(map, 'pointerdown', [106.64, 10.74]);
    pointerAt(map, 'pointermove', [106.65, 10.75]);
    pointerAt(map, 'pointerup', [106.65, 10.75]);

    const next = onChange.mock.calls[0]?.[0] as RestrictedZoneGeometry;
    expect(next.type).toBe('Polygon');
    expect(next.coordinates).toHaveLength(2);
    expect(next.coordinates[0]?.[0]).toEqual([106.61, 10.71]);
    expect(next.coordinates[1]?.[0]).toEqual([106.69, 10.79]);
    expect(map.sources.get('admin-restricted-zone-static-geometry')?.data).toMatchObject({
      features: [
        expect.objectContaining({ properties: expect.objectContaining({ selected: true }) }),
      ],
    });
  });

  it('gives the selected component priority when polygon fills overlap', async () => {
    const overlapping: RestrictedZoneGeometry = {
      type: 'MultiPolygon',
      coordinates: [polygon.coordinates, polygon.coordinates],
    };
    const onChange = vi.fn();
    render(
      <RestrictedZoneMapCanvas
        geometry={overlapping}
        mode="edit"
        onChange={onChange}
        readOnly={false}
        selectedPolygonIndex={0}
      />,
    );
    const { map } = await loadEditableMap();

    pointerAt(map, 'pointerdown', [106.7, 10.79]);
    pointerAt(map, 'pointermove', [106.71, 10.8]);
    pointerAt(map, 'pointerup', [106.71, 10.8]);

    const next = onChange.mock.calls[0]?.[0] as RestrictedZoneGeometry;
    expect(next.type).toBe('MultiPolygon');
    if (next.type !== 'MultiPolygon') throw new Error('Expected MultiPolygon');
    expect(next.coordinates[0]).not.toEqual(polygon.coordinates);
    expect(next.coordinates[1]).toEqual(polygon.coordinates);
  });

  it('leaves pointer ownership to Terra Draw when the gesture starts on a vertex', async () => {
    const onChange = vi.fn();
    render(
      <RestrictedZoneMapCanvas
        geometry={polygon}
        mode="edit"
        onChange={onChange}
        readOnly={false}
      />,
    );
    const { map } = await loadEditableMap();

    pointerAt(map, 'pointerdown', [106.68, 10.77]);
    pointerAt(map, 'pointerup', [106.68, 10.77]);

    expect(map.dragPan.disable).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('uses Terra Draw rendered guidance points to arbitrate handle gestures', async () => {
    const onChange = vi.fn();
    render(
      <RestrictedZoneMapCanvas
        geometry={polygon}
        mode="edit"
        onChange={onChange}
        readOnly={false}
      />,
    );
    const { map } = await loadEditableMap();
    map.layers.add('restricted-zone-editor-point');
    map.queryRenderedFeatures.mockReturnValue([{ properties: { selectionPoint: true } } as never]);

    pointerAt(map, 'pointerdown', [106.7, 10.79]);
    pointerAt(map, 'pointerup', [106.7, 10.79]);

    expect(map.queryRenderedFeatures).toHaveBeenCalledWith(expect.any(Array), {
      layers: ['restricted-zone-editor-point'],
    });
    expect(map.dragPan.disable).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does not start feature drag from a polygon hole or blank map area', async () => {
    const onChange = vi.fn();
    const onSelectPolygon = vi.fn();
    render(
      <RestrictedZoneMapCanvas
        geometry={polygonWithHole}
        mode="edit"
        onChange={onChange}
        onSelectPolygon={onSelectPolygon}
        readOnly={false}
        selectedPolygonIndex={0}
      />,
    );
    const { map } = await loadEditableMap();

    pointerAt(map, 'pointerdown', [106.7, 10.8]);
    pointerAt(map, 'pointerup', [106.7, 10.8]);
    pointerAt(map, 'pointerdown', [106.9, 11]);
    pointerAt(map, 'pointerup', [106.9, 11]);

    expect(onSelectPolygon).toHaveBeenCalledWith(null);
    expect(map.dragPan.disable).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('restores the original geometry and does not commit when feature drag is cancelled', async () => {
    const onChange = vi.fn();
    render(
      <RestrictedZoneMapCanvas
        geometry={polygon}
        mode="edit"
        onChange={onChange}
        readOnly={false}
      />,
    );
    const { map } = await loadEditableMap();

    pointerAt(map, 'pointerdown', [106.7, 10.79]);
    pointerAt(map, 'pointermove', [106.71, 10.8]);
    pointerAt(map, 'pointercancel', [106.71, 10.8]);

    expect(onChange).not.toHaveBeenCalled();
    expect(map.dragPan.enable).toHaveBeenCalledOnce();
    expect(map.sources.get('admin-restricted-zone-static-geometry')?.data).toMatchObject({
      features: [],
    });
  });

  it('cancels an active feature drag with Escape and restores map interaction', async () => {
    const onChange = vi.fn();
    render(
      <RestrictedZoneMapCanvas
        geometry={polygonWithHole}
        mode="edit"
        onChange={onChange}
        readOnly={false}
      />,
    );
    const { map } = await loadEditableMap();

    pointerAt(map, 'pointerdown', [106.64, 10.74]);
    pointerAt(map, 'pointermove', [106.65, 10.75]);
    fireEvent.keyDown(window, { key: 'Escape' });

    expect(onChange).not.toHaveBeenCalled();
    expect(map.dragPan.enable).toHaveBeenCalledOnce();
    expect(map.sources.get('admin-restricted-zone-static-geometry')?.data).toMatchObject({
      features: [expect.objectContaining({ geometry: polygonWithHole })],
    });
  });

  it('restores map panning when the canvas unmounts during an active feature drag', async () => {
    const onChange = vi.fn();
    const view = render(
      <RestrictedZoneMapCanvas
        geometry={polygon}
        mode="edit"
        onChange={onChange}
        readOnly={false}
      />,
    );
    const { map } = await loadEditableMap();

    pointerAt(map, 'pointerdown', [106.7, 10.79]);
    pointerAt(map, 'pointermove', [106.71, 10.8]);
    expect(map.dragPan.disable).toHaveBeenCalledOnce();
    view.unmount();

    expect(map.dragPan.enable).toHaveBeenCalledOnce();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('leaves geometry untouched while the map is in pan mode', async () => {
    const onChange = vi.fn();
    render(
      <RestrictedZoneMapCanvas
        geometry={polygon}
        mode="pan"
        onChange={onChange}
        readOnly={false}
      />,
    );
    const { map } = await loadEditableMap();

    pointerAt(map, 'pointerdown', [106.7, 10.79]);
    pointerAt(map, 'pointermove', [106.71, 10.8]);
    pointerAt(map, 'pointerup', [106.71, 10.8]);

    expect(map.dragPan.disable).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('changes modes without recreating the MapLibre or Terra Draw instances', async () => {
    const onChange = vi.fn();
    const view = render(
      <RestrictedZoneMapCanvas
        geometry={polygon}
        mode="pan"
        onChange={onChange}
        readOnly={false}
      />,
    );
    const { draw, map } = await loadEditableMap();

    view.rerender(
      <RestrictedZoneMapCanvas
        geometry={polygon}
        mode="edit"
        onChange={onChange}
        readOnly={false}
      />,
    );
    view.rerender(
      <RestrictedZoneMapCanvas
        geometry={polygon}
        mode="draw"
        onChange={onChange}
        readOnly={false}
      />,
    );
    view.rerender(
      <RestrictedZoneMapCanvas
        geometry={polygon}
        mode="edit"
        onChange={onChange}
        readOnly={false}
      />,
    );

    pointerAt(map, 'pointerdown', [106.7, 10.79]);
    pointerAt(map, 'pointermove', [106.71, 10.8]);
    pointerAt(map, 'pointerup', [106.71, 10.8]);

    expect(mocks.MapMock.instances).toHaveLength(1);
    expect(mocks.TerraDrawMock.instances).toHaveLength(1);
    expect(draw.setMode).toHaveBeenCalledWith('select');
    expect(draw.setMode).toHaveBeenCalledWith('polygon');
    expect(onChange).toHaveBeenCalledOnce();
  });
});
