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
  const markers: FakeMarker[] = [];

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
    readonly getZoom = vi.fn(() => 10);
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
    readonly element: HTMLButtonElement | undefined;
    readonly remove = vi.fn();

    constructor(options?: Readonly<{ element?: HTMLButtonElement }>) {
      this.element = options?.element;
      markers.push(this);
    }

    addTo(): this {
      return this;
    }

    getLngLat(): Readonly<{ lat: number; lng: number }> {
      return { lat: 16, lng: 108 };
    }

    on(): void {}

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
    markers,
  };
});

vi.mock('@web/features/flight-plans/components/maplibre-loader', () => ({
  loadMapLibre: vi.fn(async () => mapHarness.mapLibre),
}));

describe('RouteMap', () => {
  beforeEach(() => {
    mapHarness.maps.splice(0);
    mapHarness.markers.splice(0);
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
        'Trình duyệt này không thể hiển thị bản đồ. Bạn vẫn có thể chỉnh sửa lộ trình bên dưới.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử tải lại bản đồ' }));
    await waitFor(() => expect(mapHarness.maps).toHaveLength(1));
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
    mapHarness.maps[0]?.emit('load');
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
    mapHarness.maps[0]?.emit('load');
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
});
