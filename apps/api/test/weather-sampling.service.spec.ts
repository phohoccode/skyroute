import { describe, expect, it } from 'vitest';

import type { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { WeatherSamplingService } from '@api/modules/weather/weather-sampling.service';

function analysis(): FlightAnalysis {
  return {
    id: '42',
    inputSnapshot: {
      analysisConfig: { ruleVersion: 'mvp-unassigned', version: 'mvp-v1' },
      battery: {} as FlightAnalysis['inputSnapshot']['battery'],
      calculation: {
        calculationVersion: 'mvp-v1',
        diagnostics: [],
        kpis: {} as FlightAnalysis['inputSnapshot']['calculation']['kpis'],
        routeVersion: 1,
        segments: [
          {
            cumulativeDistanceMeters: 3000,
            cumulativeElapsedSeconds: 300,
            distanceMeters: 3000,
            from: { altitudeMeters: 10, latitude: 10, longitude: 106, order: 0, type: 'HOME' },
            index: 0,
            speedMps: 10,
            speedSource: 'DESTINATION_WAYPOINT',
            to: {
              altitudeMeters: 10,
              latitude: 10.02,
              longitude: 106.02,
              order: 1,
              type: 'WAYPOINT',
            },
            travelSeconds: 300,
            type: 'OUTBOUND',
          },
        ],
        timeline: [
          {
            arrivalElapsedSeconds: 0,
            cumulativeDistanceMeters: 0,
            departureElapsedSeconds: 0,
            eventType: 'MISSION_START',
            hoverSeconds: 0,
            point: { altitudeMeters: 10, latitude: 10, longitude: 106, order: 0, type: 'HOME' },
          },
          {
            arrivalElapsedSeconds: 300,
            cumulativeDistanceMeters: 3000,
            departureElapsedSeconds: 300,
            eventType: 'WAYPOINT_ARRIVAL',
            hoverSeconds: 0,
            point: {
              altitudeMeters: 10,
              latitude: 10.02,
              longitude: 106.02,
              order: 1,
              type: 'WAYPOINT',
            },
          },
        ],
      },
      drone: {} as FlightAnalysis['inputSnapshot']['drone'],
      route: {
        flightPlanId: '1',
        reservePercent: 20,
        routeVersion: 1,
        scheduledAt: '2030-01-01T10:00:00.000Z',
        waypoints: [
          {
            altitudeMeters: 10,
            hoverSeconds: 0,
            latitude: 10,
            longitude: 106,
            order: 0,
            speedMps: 10,
            type: 'HOME',
          },
          {
            altitudeMeters: 10,
            hoverSeconds: 0,
            latitude: 10.02,
            longitude: 106.02,
            order: 1,
            speedMps: 10,
            type: 'WAYPOINT',
          },
        ],
      },
      snapshotVersion: 'mvp-v1',
    },
  } as unknown as FlightAnalysis;
}

describe('WeatherSamplingService', () => {
  it('selects stable timeline-adjusted home, waypoint, and long-segment samples from the immutable snapshot', () => {
    const service = new WeatherSamplingService();
    const first = service.select(analysis(), 6, 'OPEN_METEO');
    expect(first.map((sample) => sample.sampleType)).toEqual([
      'HOME',
      'SEGMENT_MIDPOINT',
      'WAYPOINT',
    ]);
    expect(first.map((sample) => sample.targetAt)).toEqual([
      '2030-01-01T10:00:00.000Z',
      '2030-01-01T10:02:30.000Z',
      '2030-01-01T10:05:00.000Z',
    ]);
    expect(first.map((sample) => sample.sampleKey)).toEqual(
      service.select(analysis(), 6, 'OPEN_METEO').map((sample) => sample.sampleKey),
    );
    expect(service.select(analysis(), 1, 'OPEN_METEO')).toHaveLength(1);
  });

  it('keeps the Home Point and deterministic waypoint endpoints within the sample ceiling', () => {
    const service = new WeatherSamplingService();
    const samples = service.select(analysis(), 2, 'OPEN_METEO');

    expect(samples[0]).toMatchObject({ sampleType: 'HOME', waypointOrder: 0 });
    expect(samples.map((sample) => sample.waypointOrder)).toContain(1);
    expect(new Set(samples.map((sample) => `${sample.latitude}:${sample.longitude}`)).size).toBe(
      samples.length,
    );
  });
});
