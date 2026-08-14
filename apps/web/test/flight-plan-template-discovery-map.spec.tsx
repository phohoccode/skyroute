import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { FlightPlanTemplateDiscoveryMapCanvas } from '@web/features/flight-plan-templates/components/flight-plan-template-discovery-map-canvas';
import type { FlightPlanTemplateListItem } from '@web/features/flight-plan-templates/types';

type EventHandler = () => void;

const mapMocks = vi.hoisted(() => {
  class MapMock {
    public static instances: MapMock[] = [];
    public readonly addControl = vi.fn();
    public readonly easeTo = vi.fn();
    public readonly fitBounds = vi.fn();
    public readonly getStyle = vi.fn(() => ({ layers: [] }));
    public readonly remove = vi.fn();
    public readonly setPaintProperty = vi.fn();
    private readonly handlers = new Map<string, EventHandler[]>();

    public constructor() {
      MapMock.instances.push(this);
    }

    public on(event: string, handler: EventHandler): void {
      this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
    }

    public once(event: string, handler: EventHandler): void {
      this.on(event, handler);
    }

    public emit(event: string): void {
      this.handlers.get(event)?.forEach((handler) => handler());
    }
  }

  class MarkerMock {
    public static instances: MarkerMock[] = [];
    public readonly remove = vi.fn();
    public readonly element: HTMLElement;

    public constructor(options: Readonly<{ element: HTMLElement }>) {
      this.element = options.element;
      MarkerMock.instances.push(this);
    }

    public addTo(): this {
      return this;
    }

    public setLngLat(): this {
      return this;
    }
  }

  class LngLatBoundsMock {
    public readonly extend = vi.fn().mockReturnThis();
  }

  return {
    LngLatBoundsMock,
    MapMock,
    MarkerMock,
    NavigationControlMock: class NavigationControlMock {},
  };
});

vi.mock('@web/lib/map/maplibre-loader', () => ({
  loadMapLibre: () =>
    Promise.resolve({
      LngLatBounds: mapMocks.LngLatBoundsMock,
      Map: mapMocks.MapMock,
      Marker: mapMocks.MarkerMock,
      NavigationControl: mapMocks.NavigationControlMock,
    }),
}));

function template(id: string, name: string): FlightPlanTemplateListItem {
  return {
    averageRating: null,
    author: { displayName: 'Tác giả' },
    category: 'SCENIC',
    confirmedFlightCount: 2,
    cover: null,
    createdAt: '2026-08-01T00:00:00.000Z',
    description: null,
    id,
    isOwner: false,
    moderation: null,
    location: null,
    name,
    publishedAt: '2026-08-01T00:00:00.000Z',
    ratingCount: 0,
    reviewCount: 0,
    poiCount: 0,
    reservePercent: '20.00',
    saveCount: 0,
    savedByCurrentUser: false,
    routeSummary: {
      bounds: { east: 106.1, north: 10.1, south: 10, west: 106 },
      centroid: { latitude: 10.05, longitude: 106.05 },
      distanceMeters: '1200.000',
      durationSeconds: '300.000',
    },
    status: 'PUBLISHED',
    updatedAt: '2026-08-01T00:00:00.000Z',
    useCount: 2,
    usedByCurrentUser: false,
    versionId: '1',
    versionNumber: 1,
    waypointCount: 2,
  };
}

describe('FlightPlanTemplateDiscoveryMapCanvas', () => {
  it('keeps one map instance while markers and selection update', async () => {
    const onSelect = vi.fn();
    const first = template('1', 'Tuyến một');
    const second = template('2', 'Tuyến hai');
    const view = render(
      <FlightPlanTemplateDiscoveryMapCanvas
        items={[first, second]}
        onSelect={onSelect}
        selectedId={null}
      />,
    );
    await waitFor(() => expect(mapMocks.MapMock.instances).toHaveLength(1));
    act(() => mapMocks.MapMock.instances[0]?.emit('load'));
    await waitFor(() => expect(mapMocks.MarkerMock.instances).toHaveLength(2));

    fireEvent.click(mapMocks.MarkerMock.instances[0]?.element as HTMLElement);
    expect(onSelect).toHaveBeenCalledWith('1');

    view.rerender(
      <FlightPlanTemplateDiscoveryMapCanvas
        items={[first, second]}
        onSelect={onSelect}
        selectedId="2"
      />,
    );
    await waitFor(() => expect(mapMocks.MarkerMock.instances).toHaveLength(4));
    expect(mapMocks.MapMock.instances).toHaveLength(1);
    expect(mapMocks.MarkerMock.instances[3]?.element).toHaveClass('bg-destructive');

    view.unmount();
    expect(mapMocks.MapMock.instances[0]?.remove).toHaveBeenCalledOnce();
  });
});
