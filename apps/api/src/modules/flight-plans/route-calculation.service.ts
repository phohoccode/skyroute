import { Injectable } from '@nestjs/common';

import type { WaypointResponse } from './dto/flight-plan.response';
import {
  ROUTE_CALCULATION_VERSION,
  type RouteCalculationDiagnostic,
  type RouteCalculationPoint,
  type RouteCalculationResponse,
  type RouteCalculationSegment,
  type RouteTimelineEvent,
} from './dto/route-calculation.response';
import { WaypointType } from './entities/flight-plan.enums';
import {
  InvalidSegmentSpeedException,
  RouteCalculationFailedException,
  RouteGeometryInvalidException,
  RouteIncompleteException,
} from './flight-plan.exceptions';

const EARTH_MEAN_RADIUS_METERS = 6_371_008.8;
const ZERO_LENGTH_DISTANCE_METERS = 0.000001;
const INTERSECTION_EPSILON = 0.0000000001;

type CalculationInput = Readonly<{
  maximumSpeedMps: number;
  routeVersion: number;
  waypoints: readonly WaypointResponse[];
}>;

type NormalizedPoint = RouteCalculationPoint &
  Readonly<{
    hoverSeconds: number;
    speedMps: number;
  }>;

function toRadians(value: number): number {
  return (value * Math.PI) / 180;
}

function finite(value: number): boolean {
  return Number.isFinite(value);
}

/** Haversine distance is geodesic, linear in route size, and antimeridian-safe. */
export function geodesicDistanceMeters(
  from: Readonly<{ latitude: number; longitude: number }>,
  to: Readonly<{ latitude: number; longitude: number }>,
): number {
  const latitudeDelta = toRadians(to.latitude - from.latitude);
  const longitudeDelta = toRadians(to.longitude - from.longitude);
  const latitudeFrom = toRadians(from.latitude);
  const latitudeTo = toRadians(to.latitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(latitudeFrom) * Math.cos(latitudeTo) * Math.sin(longitudeDelta / 2) ** 2;
  const normalizedHaversine = Math.min(1, Math.max(0, haversine));
  const distance =
    EARTH_MEAN_RADIUS_METERS *
    2 *
    Math.atan2(Math.sqrt(normalizedHaversine), Math.sqrt(1 - normalizedHaversine));

  if (!finite(distance) || distance < 0) {
    throw new RouteCalculationFailedException();
  }

  return distance;
}

function assertPoint(point: WaypointResponse, index: number): NormalizedPoint {
  const latitude = point.latitude;
  const longitude = point.longitude;
  const altitudeMeters = Number(point.altitudeMeters);
  const speedMps = Number(point.speedMps);
  const hoverSeconds = Number(point.hoverSeconds);

  if (
    point.order !== index ||
    !finite(latitude) ||
    !finite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180 ||
    !finite(altitudeMeters) ||
    altitudeMeters < 0 ||
    !finite(hoverSeconds) ||
    hoverSeconds < 0
  ) {
    throw new RouteGeometryInvalidException();
  }
  if (!finite(speedMps) || speedMps <= 0) {
    throw new InvalidSegmentSpeedException(point.order);
  }

  return {
    altitudeMeters,
    hoverSeconds,
    latitude,
    longitude,
    order: point.order,
    speedMps,
    type: point.type,
  };
}

function pointReference(point: NormalizedPoint): RouteCalculationPoint {
  return {
    altitudeMeters: point.altitudeMeters,
    latitude: point.latitude,
    longitude: point.longitude,
    order: point.order,
    type: point.type,
  };
}

function unwrapLongitudes(
  points: readonly NormalizedPoint[],
): readonly Readonly<{ x: number; y: number }>[] {
  let offset = 0;
  let previousLongitude = points[0]?.longitude ?? 0;

  return points.map((point) => {
    const longitudeDelta = point.longitude - previousLongitude;
    if (longitudeDelta > 180) offset -= 360;
    if (longitudeDelta < -180) offset += 360;
    previousLongitude = point.longitude;
    return { x: point.longitude + offset, y: point.latitude };
  });
}

function cross(
  origin: Readonly<{ x: number; y: number }>,
  first: Readonly<{ x: number; y: number }>,
  second: Readonly<{ x: number; y: number }>,
): number {
  return (
    (first.x - origin.x) * (second.y - origin.y) - (first.y - origin.y) * (second.x - origin.x)
  );
}

function onSegment(
  start: Readonly<{ x: number; y: number }>,
  point: Readonly<{ x: number; y: number }>,
  end: Readonly<{ x: number; y: number }>,
): boolean {
  return (
    point.x >= Math.min(start.x, end.x) - INTERSECTION_EPSILON &&
    point.x <= Math.max(start.x, end.x) + INTERSECTION_EPSILON &&
    point.y >= Math.min(start.y, end.y) - INTERSECTION_EPSILON &&
    point.y <= Math.max(start.y, end.y) + INTERSECTION_EPSILON
  );
}

function segmentsIntersect(
  firstStart: Readonly<{ x: number; y: number }>,
  firstEnd: Readonly<{ x: number; y: number }>,
  secondStart: Readonly<{ x: number; y: number }>,
  secondEnd: Readonly<{ x: number; y: number }>,
): boolean {
  const firstSecondStart = cross(firstStart, firstEnd, secondStart);
  const firstSecondEnd = cross(firstStart, firstEnd, secondEnd);
  const secondFirstStart = cross(secondStart, secondEnd, firstStart);
  const secondFirstEnd = cross(secondStart, secondEnd, firstEnd);
  const properCrossing =
    ((firstSecondStart > INTERSECTION_EPSILON && firstSecondEnd < -INTERSECTION_EPSILON) ||
      (firstSecondStart < -INTERSECTION_EPSILON && firstSecondEnd > INTERSECTION_EPSILON)) &&
    ((secondFirstStart > INTERSECTION_EPSILON && secondFirstEnd < -INTERSECTION_EPSILON) ||
      (secondFirstStart < -INTERSECTION_EPSILON && secondFirstEnd > INTERSECTION_EPSILON));

  if (properCrossing) return true;
  if (
    Math.abs(firstSecondStart) <= INTERSECTION_EPSILON &&
    onSegment(firstStart, secondStart, firstEnd)
  )
    return true;
  if (
    Math.abs(firstSecondEnd) <= INTERSECTION_EPSILON &&
    onSegment(firstStart, secondEnd, firstEnd)
  )
    return true;
  if (
    Math.abs(secondFirstStart) <= INTERSECTION_EPSILON &&
    onSegment(secondStart, firstStart, secondEnd)
  )
    return true;
  return (
    Math.abs(secondFirstEnd) <= INTERSECTION_EPSILON && onSegment(secondStart, firstEnd, secondEnd)
  );
}

function selfIntersectionDiagnostics(
  points: readonly NormalizedPoint[],
): readonly RouteCalculationDiagnostic[] {
  const normalized = unwrapLongitudes(points);
  const diagnostics: RouteCalculationDiagnostic[] = [];

  for (let first = 0; first < normalized.length - 1; first += 1) {
    for (let second = first + 2; second < normalized.length - 1; second += 1) {
      const firstStart = normalized[first];
      const firstEnd = normalized[first + 1];
      const secondStart = normalized[second];
      const secondEnd = normalized[second + 1];
      if (
        firstStart !== undefined &&
        firstEnd !== undefined &&
        secondStart !== undefined &&
        secondEnd !== undefined &&
        segmentsIntersect(firstStart, firstEnd, secondStart, secondEnd)
      ) {
        diagnostics.push({
          code: 'SELF_INTERSECTION',
          message: 'Non-adjacent outbound route segments intersect.',
          segmentIndices: [first, second],
        });
      }
    }
  }

  return diagnostics;
}

@Injectable()
export class RouteCalculationService {
  public calculate(input: CalculationInput): RouteCalculationResponse {
    if (!finite(input.maximumSpeedMps) || input.maximumSpeedMps <= 0) {
      throw new RouteCalculationFailedException();
    }

    const points = input.waypoints.map(assertPoint);
    const home = points[0];
    if (
      points.length < 2 ||
      home === undefined ||
      home.type !== WaypointType.HOME ||
      points.slice(1).some((point) => point.type !== WaypointType.WAYPOINT)
    ) {
      throw new RouteIncompleteException();
    }

    const diagnostics = [...selfIntersectionDiagnostics(points)];
    const segments: RouteCalculationSegment[] = [];
    const timeline: RouteTimelineEvent[] = [];
    let cumulativeDistanceMeters = 0;
    let elapsedSeconds = 0;
    let outboundDistanceMeters = 0;
    let outboundTravelSeconds = 0;
    let totalHoverSeconds = 0;

    timeline.push({
      arrivalElapsedSeconds: 0,
      cumulativeDistanceMeters: 0,
      departureElapsedSeconds: 0,
      eventType: 'MISSION_START',
      hoverSeconds: 0,
      point: pointReference(home),
    });

    for (let index = 1; index < points.length; index += 1) {
      const from = points[index - 1];
      const to = points[index];
      if (from === undefined || to === undefined) throw new RouteCalculationFailedException();
      if (to.speedMps > input.maximumSpeedMps) {
        throw new InvalidSegmentSpeedException(to.order);
      }
      const distanceMeters = geodesicDistanceMeters(from, to);
      const travelSeconds = distanceMeters / to.speedMps;
      if (!finite(travelSeconds)) throw new RouteCalculationFailedException();
      if (distanceMeters <= ZERO_LENGTH_DISTANCE_METERS) {
        diagnostics.push({
          code: 'ZERO_LENGTH_SEGMENT',
          message: 'This segment has identical start and end coordinates.',
          segmentIndices: [segments.length],
        });
      }
      cumulativeDistanceMeters += distanceMeters;
      elapsedSeconds += travelSeconds;
      outboundDistanceMeters += distanceMeters;
      outboundTravelSeconds += travelSeconds;
      segments.push({
        cumulativeDistanceMeters,
        cumulativeElapsedSeconds: elapsedSeconds,
        distanceMeters,
        from: pointReference(from),
        index: segments.length,
        speedMps: to.speedMps,
        speedSource: 'DESTINATION_WAYPOINT',
        to: pointReference(to),
        travelSeconds,
        type: 'OUTBOUND',
      });
      timeline.push({
        arrivalElapsedSeconds: elapsedSeconds,
        cumulativeDistanceMeters,
        departureElapsedSeconds: elapsedSeconds,
        eventType: 'WAYPOINT_ARRIVAL',
        hoverSeconds: to.hoverSeconds,
        point: pointReference(to),
      });
      elapsedSeconds += to.hoverSeconds;
      totalHoverSeconds += to.hoverSeconds;
      timeline.push({
        arrivalElapsedSeconds: elapsedSeconds - to.hoverSeconds,
        cumulativeDistanceMeters,
        departureElapsedSeconds: elapsedSeconds,
        eventType: 'WAYPOINT_DEPARTURE',
        hoverSeconds: to.hoverSeconds,
        point: pointReference(to),
      });
    }

    const last = points.at(-1);
    if (last === undefined || last.speedMps > input.maximumSpeedMps) {
      throw new InvalidSegmentSpeedException(last?.order ?? 0);
    }
    const returnDistanceMeters = geodesicDistanceMeters(last, home);
    const returnTravelSeconds = returnDistanceMeters / last.speedMps;
    if (!finite(returnTravelSeconds)) throw new RouteCalculationFailedException();
    if (returnDistanceMeters <= ZERO_LENGTH_DISTANCE_METERS) {
      diagnostics.push({
        code: 'ZERO_LENGTH_SEGMENT',
        message: 'The return-to-home segment has identical start and end coordinates.',
        segmentIndices: [segments.length],
      });
    }
    cumulativeDistanceMeters += returnDistanceMeters;
    elapsedSeconds += returnTravelSeconds;
    segments.push({
      cumulativeDistanceMeters,
      cumulativeElapsedSeconds: elapsedSeconds,
      distanceMeters: returnDistanceMeters,
      from: pointReference(last),
      index: segments.length,
      speedMps: last.speedMps,
      speedSource: 'LAST_WAYPOINT',
      to: pointReference(home),
      travelSeconds: returnTravelSeconds,
      type: 'RETURN_HOME',
    });
    timeline.push({
      arrivalElapsedSeconds: elapsedSeconds,
      cumulativeDistanceMeters,
      departureElapsedSeconds: elapsedSeconds,
      eventType: 'RETURN_HOME',
      hoverSeconds: 0,
      point: pointReference(home),
    });

    const totalTravelSeconds = outboundTravelSeconds + returnTravelSeconds;
    const totalMissionSeconds = totalTravelSeconds + totalHoverSeconds;
    if (
      ![cumulativeDistanceMeters, totalTravelSeconds, totalHoverSeconds, totalMissionSeconds].every(
        finite,
      )
    ) {
      throw new RouteCalculationFailedException();
    }

    return {
      calculationVersion: ROUTE_CALCULATION_VERSION,
      diagnostics,
      kpis: {
        outboundDistanceMeters,
        outboundTravelSeconds,
        returnDistanceMeters,
        returnSpeedMps: last.speedMps,
        returnTravelSeconds,
        reserveTimeSeconds: null,
        segmentCount: segments.length,
        totalDistanceMeters: cumulativeDistanceMeters,
        totalHoverSeconds,
        totalMissionSeconds,
        totalTravelSeconds,
        waypointCount: points.length,
      },
      routeVersion: input.routeVersion,
      segments,
      timeline,
    };
  }
}
