import { Injectable } from '@nestjs/common';

import { sha256CanonicalJson } from '@api/modules/analyses/canonical-json';
import type { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { WaypointType } from '@api/modules/flight-plans/entities/flight-plan.enums';

import { WeatherSampleType } from '../analyses/entities/analysis-weather-snapshot.entity';

export const WEATHER_SAMPLING_VERSION = 'weather-sampling-mvp-v1';
const coordinatePrecision = 4;
const longSegmentMeters = 2_000;

export type WeatherSamplePoint = Readonly<{
  cumulativeElapsedSeconds: number;
  latitude: number;
  longitude: number;
  sampleKey: string;
  sampleType: WeatherSampleType;
  segmentIndex: number | null;
  strategyVersion: typeof WEATHER_SAMPLING_VERSION;
  targetAt: string;
  waypointOrder: number | null;
  waypointType: WaypointType | null;
}>;

function normalizedCoordinate(value: number): number {
  return Number(value.toFixed(coordinatePrecision));
}

function targetAt(scheduledAt: Date, elapsedSeconds: number): string {
  return new Date(scheduledAt.getTime() + Math.round(elapsedSeconds * 1_000)).toISOString();
}

function stableOrder(
  left: Omit<WeatherSamplePoint, 'sampleKey'>,
  right: Omit<WeatherSamplePoint, 'sampleKey'>,
): number {
  return (
    left.cumulativeElapsedSeconds - right.cumulativeElapsedSeconds ||
    left.sampleType.localeCompare(right.sampleType) ||
    (left.segmentIndex ?? -1) - (right.segmentIndex ?? -1)
  );
}

function coordinateKey(sample: Omit<WeatherSamplePoint, 'sampleKey'>): string {
  return `${sample.latitude.toFixed(coordinatePrecision)}:${sample.longitude.toFixed(coordinatePrecision)}`;
}

@Injectable()
export class WeatherSamplingService {
  public select(
    analysis: FlightAnalysis,
    maxPoints: number,
    providerName: string,
  ): readonly WeatherSamplePoint[] {
    const scheduledAt = new Date(analysis.inputSnapshot.route.scheduledAt);
    if (
      !Number.isFinite(scheduledAt.getTime()) ||
      scheduledAt.toISOString() !== analysis.inputSnapshot.route.scheduledAt
    ) {
      throw new Error('WEATHER_SAMPLE_SELECTION_FAILED');
    }
    const candidates: Omit<WeatherSamplePoint, 'sampleKey'>[] = [];
    const home = analysis.inputSnapshot.route.waypoints.find(
      (point) => point.type === WaypointType.HOME,
    );
    if (home === undefined) throw new Error('WEATHER_SAMPLE_SELECTION_FAILED');
    candidates.push({
      cumulativeElapsedSeconds: 0,
      latitude: normalizedCoordinate(home.latitude),
      longitude: normalizedCoordinate(home.longitude),
      sampleType: WeatherSampleType.HOME,
      segmentIndex: null,
      strategyVersion: WEATHER_SAMPLING_VERSION,
      targetAt: targetAt(scheduledAt, 0),
      waypointOrder: home.order,
      waypointType: home.type,
    });
    for (const event of analysis.inputSnapshot.calculation.timeline) {
      if (event.eventType !== 'WAYPOINT_ARRIVAL') continue;
      candidates.push({
        cumulativeElapsedSeconds: event.arrivalElapsedSeconds,
        latitude: normalizedCoordinate(event.point.latitude),
        longitude: normalizedCoordinate(event.point.longitude),
        sampleType: WeatherSampleType.WAYPOINT,
        segmentIndex: null,
        strategyVersion: WEATHER_SAMPLING_VERSION,
        targetAt: targetAt(scheduledAt, event.arrivalElapsedSeconds),
        waypointOrder: event.point.order,
        waypointType: event.point.type,
      });
    }
    for (const segment of analysis.inputSnapshot.calculation.segments) {
      if (segment.distanceMeters < longSegmentMeters) continue;
      const elapsed = segment.cumulativeElapsedSeconds - segment.travelSeconds / 2;
      candidates.push({
        cumulativeElapsedSeconds: elapsed,
        latitude: normalizedCoordinate((segment.from.latitude + segment.to.latitude) / 2),
        longitude: normalizedCoordinate((segment.from.longitude + segment.to.longitude) / 2),
        sampleType: WeatherSampleType.SEGMENT_MIDPOINT,
        segmentIndex: segment.index,
        strategyVersion: WEATHER_SAMPLING_VERSION,
        targetAt: targetAt(scheduledAt, elapsed),
        waypointOrder: null,
        waypointType: null,
      });
    }
    const unique = new Map<string, Omit<WeatherSamplePoint, 'sampleKey'>>();
    for (const candidate of candidates) {
      const key = coordinateKey(candidate);
      if (!unique.has(key)) unique.set(key, candidate);
    }
    const ordered = [...unique.values()].toSorted(stableOrder);
    const required = ordered.filter((sample) =>
      sample.sampleType === WeatherSampleType.HOME
        ? true
        : sample.sampleType === WeatherSampleType.WAYPOINT &&
          (sample.waypointOrder === 1 ||
            sample.waypointOrder === analysis.inputSnapshot.route.waypoints.at(-1)?.order),
    );
    const selected = [
      ...new Map(required.map((sample) => [coordinateKey(sample), sample])).values(),
    ];
    for (const sample of ordered) {
      if (selected.length >= maxPoints) break;
      if (!selected.some((current) => coordinateKey(current) === coordinateKey(sample))) {
        selected.push(sample);
      }
    }
    return selected
      .toSorted(stableOrder)
      .slice(0, maxPoints)
      .map((sample) => ({
        ...sample,
        sampleKey: sha256CanonicalJson({
          analysisId: analysis.id,
          latitude: sample.latitude,
          longitude: sample.longitude,
          providerName,
          strategyVersion: sample.strategyVersion,
          targetAt: sample.targetAt,
        }),
      }));
  }
}
