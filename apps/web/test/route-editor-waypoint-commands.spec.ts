import { describe, expect, it } from 'vitest';

import {
  getSelectionAfterWaypointRemoval,
  getWaypointMoveTarget,
  type RoutePointValues,
} from '../src/features/flight-plans/components/use-route-waypoint-commands';

function point(clientId: string, type: 'HOME' | 'WAYPOINT'): RoutePointValues {
  return {
    altitudeMeters: 10,
    clientId,
    hoverSeconds: 0,
    latitude: 16,
    longitude: 108,
    speedMps: 2,
    type,
  };
}

const route = [point('home', 'HOME'), point('one', 'WAYPOINT'), point('two', 'WAYPOINT')];

describe('route waypoint commands', () => {
  it('selects the following point after removal and falls back to the previous point', () => {
    expect(getSelectionAfterWaypointRemoval(route, 1)).toBe('two');
    expect(getSelectionAfterWaypointRemoval(route, 2)).toBe('one');
  });

  it('clears selection when the final route point is removed', () => {
    expect(getSelectionAfterWaypointRemoval([route[0]!], 0)).toBeNull();
  });

  it('returns an immutable move target for valid waypoint reordering', () => {
    expect(getWaypointMoveTarget(route, 2, 'UP')).toEqual({ clientId: 'two', nextIndex: 1 });
    expect(getWaypointMoveTarget(route, 1, 'DOWN')).toEqual({ clientId: 'one', nextIndex: 2 });
    expect(route.map((candidate) => candidate.clientId)).toEqual(['home', 'one', 'two']);
  });

  it('does not move HOME or a waypoint outside the route', () => {
    expect(getWaypointMoveTarget(route, 0, 'DOWN')).toBeNull();
    expect(getWaypointMoveTarget(route, 1, 'UP')).toBeNull();
    expect(getWaypointMoveTarget(route, 2, 'DOWN')).toBeNull();
  });
});
