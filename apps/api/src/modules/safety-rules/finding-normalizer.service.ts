import { Injectable } from '@nestjs/common';

import { getSafetyFindingCatalogItem } from '@api/modules/analyses/finding-code.catalog';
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
      reasonCode: getSafetyFindingCatalogItem(finding.code)?.defaultReasonCode ?? null,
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
