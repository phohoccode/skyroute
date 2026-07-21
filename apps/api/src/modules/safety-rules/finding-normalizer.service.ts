import { Injectable } from '@nestjs/common';

import type { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';

export type NormalizedFindingCategory =
  'BATTERY' | 'DATA_QUALITY' | 'RESTRICTED_ZONE' | 'SYSTEM' | 'TERRAIN' | 'WEATHER';
export type NormalizedFindingLocation =
  | Readonly<{ type: 'NONE' }>
  | Readonly<{ type: 'SEGMENT'; segmentIndex: number }>
  | Readonly<{ type: 'TIMELINE_EVENT'; timelineKey: string; segmentIndex: number | null }>;
export type NormalizedMeasuredValue = Readonly<{
  comparison: 'EXCEEDS' | 'BELOW';
  name: string;
  threshold: number;
  unit: string;
  value: number;
}>;
export type NormalizedFinding = Readonly<{
  analysisId: string;
  category: NormalizedFindingCategory;
  code: string;
  freshness: Readonly<{ fetchedAt: string | null; forecastAt: string | null; stale: boolean }>;
  id: string;
  isBlocker: boolean;
  location: NormalizedFindingLocation;
  measuredValues: readonly NormalizedMeasuredValue[];
  message: string;
  metadataSchemaVersion: string | null;
  recommendation: string | null;
  reasonCode: string | null;
  source: Readonly<{
    name: string | null;
    recordRef: string | null;
    type: string;
    version: string | null;
  }>;
}>;

function record(value: unknown): Readonly<Record<string, unknown>> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : null;
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function category(code: string): NormalizedFindingCategory {
  if (code.startsWith('RESTRICTED_ZONE_')) return 'RESTRICTED_ZONE';
  if (code.startsWith('WEATHER_')) return 'WEATHER';
  if (code.startsWith('TERRAIN_')) return 'TERRAIN';
  if (code.startsWith('BATTERY_')) return 'BATTERY';
  if (code.startsWith('DATA_QUALITY_')) return 'DATA_QUALITY';
  return 'SYSTEM';
}

function reasonCode(code: string): string | null {
  const values: Readonly<Record<string, string>> = {
    BATTERY_RETURN_RESERVE_NOT_MET: 'BATTERY_RETURN_RESERVE_BELOW_POLICY',
    BATTERY_UPPER_CONSUMPTION_EXCEEDS_CAPACITY: 'BATTERY_UPPER_ESTIMATE_EXCEEDS_CAPACITY',
    RESTRICTED_ZONE_INTERSECTION_WARNING: 'ROUTE_INTERSECTS_ADVISORY_ZONE',
    RESTRICTED_ZONE_PROXIMITY_WARNING: 'ROUTE_NEAR_PROHIBITED_ZONE',
    RESTRICTED_ZONE_INTERSECTION_PROHIBITED: 'ROUTE_INTERSECTS_PROHIBITED_ZONE',
    TERRAIN_CLEARANCE_LOW: 'TERRAIN_CLEARANCE_ADVISORY',
    TERRAIN_COVERAGE_LOW: 'TERRAIN_DATA_QUALITY_REDUCED',
    TERRAIN_DATA_LOW_RESOLUTION: 'TERRAIN_DATA_QUALITY_REDUCED',
    TERRAIN_DATA_UNAVAILABLE: 'TERRAIN_DATA_QUALITY_REDUCED',
    TERRAIN_ELEVATION_CHANGE_LARGE: 'TERRAIN_DATA_QUALITY_REDUCED',
    TERRAIN_ROUTE_BELOW_SURFACE_ESTIMATE: 'TERRAIN_CLEARANCE_ADVISORY',
    WEATHER_CONFIDENCE_LOW: 'WEATHER_DATA_QUALITY_REDUCED',
    WEATHER_DATA_QUALITY_REDUCED: 'WEATHER_DATA_QUALITY_REDUCED',
    WEATHER_GUST_LIMIT_EXCEEDED: 'GUST_EXCEEDS_DRONE_LIMIT',
    WEATHER_GUST_LIMIT_APPROACHING: 'WIND_APPROACHES_DRONE_LIMIT',
    WEATHER_LOW_VISIBILITY_ADVISORY: 'LOW_VISIBILITY_ADVISORY',
    WEATHER_PRECIPITATION_ADVISORY: 'PRECIPITATION_ADVISORY',
    WEATHER_WIND_LIMIT_EXCEEDED: 'WIND_EXCEEDS_DRONE_LIMIT',
    WEATHER_WIND_LIMIT_APPROACHING: 'WIND_APPROACHES_DRONE_LIMIT',
  };
  return values[code] ?? null;
}

@Injectable()
export class FindingNormalizer {
  public normalize(finding: RiskFinding): NormalizedFinding {
    const metadata = record(finding.sourceMetadata) ?? {};
    const weather = record(metadata.weather);
    const battery = record(metadata.battery);
    const restrictedZone = record(metadata.restrictedZone);
    const locationMetadata = record(finding.locationMetadata);
    const segmentIndex = finite(locationMetadata?.segmentIndex);
    const timelineKey =
      typeof locationMetadata?.timelineKey === 'string' ? locationMetadata.timelineKey : null;
    const measuredValues: NormalizedMeasuredValue[] = [];
    if (weather !== null) {
      const value = finite(weather.conditionValue);
      const threshold = finite(weather.threshold);
      if (value !== null && threshold !== null) {
        measuredValues.push({
          comparison: 'EXCEEDS',
          name: finding.code.startsWith('WEATHER_GUST')
            ? 'windGustMetersPerSecond'
            : 'windSpeedMetersPerSecond',
          threshold,
          unit: 'm/s',
          value,
        });
      }
    }
    if (battery !== null) {
      const upperConsumption = finite(battery.upperConsumptionFraction);
      const upperRemaining = finite(battery.upperRemainingFraction);
      const reservePercent = finite(battery.reservePercent);
      if (
        finding.code === 'BATTERY_UPPER_CONSUMPTION_EXCEEDS_CAPACITY' &&
        upperConsumption !== null
      ) {
        measuredValues.push({
          comparison: 'EXCEEDS',
          name: 'upperConsumptionFraction',
          threshold: 1,
          unit: 'fraction',
          value: upperConsumption,
        });
      }
      if (
        finding.code === 'BATTERY_RETURN_RESERVE_NOT_MET' &&
        upperRemaining !== null &&
        reservePercent !== null
      ) {
        measuredValues.push({
          comparison: 'BELOW',
          name: 'upperRemainingFraction',
          threshold: reservePercent / 100,
          unit: 'fraction',
          value: upperRemaining,
        });
      }
    }
    const location: NormalizedFindingLocation =
      timelineKey !== null
        ? { segmentIndex, timelineKey, type: 'TIMELINE_EVENT' }
        : segmentIndex !== null
          ? { segmentIndex, type: 'SEGMENT' }
          : { type: 'NONE' };
    const source = weather ?? battery ?? restrictedZone;
    return {
      analysisId: finding.flightAnalysisId,
      category: category(finding.code),
      code: finding.code,
      freshness: {
        fetchedAt: null,
        forecastAt: typeof weather?.forecastAt === 'string' ? weather.forecastAt : null,
        stale: weather?.cacheStatus === 'STALE_FALLBACK',
      },
      id: finding.findingKey ?? `legacy:${finding.id}`,
      isBlocker: finding.isBlocker,
      location,
      measuredValues,
      message: finding.message,
      metadataSchemaVersion: finding.findingMetadataVersion,
      recommendation: finding.recommendation,
      reasonCode: reasonCode(finding.code),
      source: {
        name:
          typeof metadata.providerName === 'string'
            ? metadata.providerName
            : typeof restrictedZone?.sourceName === 'string'
              ? restrictedZone.sourceName
              : 'BATTERY_ESTIMATE',
        recordRef:
          typeof restrictedZone?.sourceZoneId === 'string'
            ? restrictedZone.sourceZoneId
            : typeof weather?.sampleKey === 'string'
              ? weather.sampleKey
              : timelineKey,
        type:
          source === restrictedZone
            ? 'RESTRICTED_ZONE'
            : source === weather
              ? 'WEATHER_SAMPLE'
              : 'BATTERY_ESTIMATE',
        version:
          typeof metadata.providerVersion === 'string'
            ? metadata.providerVersion
            : typeof restrictedZone?.sourceVersion === 'number'
              ? String(restrictedZone.sourceVersion)
              : typeof battery?.formulaVersion === 'string'
                ? battery.formulaVersion
                : null,
      },
    };
  }
}
