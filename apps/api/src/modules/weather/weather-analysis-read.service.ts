import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import type { AuthenticatedPrincipal } from '@api/common/auth/authenticated-principal';
import {
  AnalysisProviderType,
  FlightAnalysisStatus,
  ProviderFreshnessStatus,
} from '@api/modules/analyses/entities/analysis.enums';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import {
  AnalysisWeatherSnapshot,
  WeatherSampleStatus,
  WeatherSampleType,
} from '@api/modules/analyses/entities/analysis-weather-snapshot.entity';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';
import { FlightPlanStatus } from '@api/modules/flight-plans/entities/flight-plan.enums';
import { FlightPlanNotFoundException } from '@api/modules/flight-plans/flight-plan.exceptions';

type WeatherProviderState = 'AVAILABLE' | 'NOT_RUN' | 'UNAVAILABLE';
type WeatherProviderStatus = 'SUCCEEDED' | 'PARTIAL' | 'FAILED' | null;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function numberColumn(value: string): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function conditionValues(sample: AnalysisWeatherSnapshot): Readonly<Record<string, unknown>> {
  if (!isRecord(sample.normalizedPayload) || !isRecord(sample.normalizedPayload.conditions)) {
    return {};
  }
  return sample.normalizedPayload.conditions;
}

function metadataValues(sample: AnalysisWeatherSnapshot): Readonly<Record<string, unknown>> {
  if (!isRecord(sample.normalizedPayload) || !isRecord(sample.normalizedPayload.metadata)) {
    return {};
  }
  return sample.normalizedPayload.metadata;
}

function providerStatus(provider: AnalysisProviderSnapshot | null): WeatherProviderStatus {
  const status = provider?.coverageMetadata?.status;
  return status === 'SUCCEEDED' || status === 'PARTIAL' || status === 'FAILED' ? status : null;
}

function providerState(
  analysis: FlightAnalysis,
  provider: AnalysisProviderSnapshot | null,
): WeatherProviderState {
  if (provider !== null) return 'AVAILABLE';
  return analysis.status === FlightAnalysisStatus.FAILED ? 'UNAVAILABLE' : 'NOT_RUN';
}

function findingSampleKey(finding: RiskFinding): string | null {
  const weather = finding.sourceMetadata?.weather;
  return weather === undefined ? null : weather.sampleKey;
}

export type WeatherAnalysisResponse = Readonly<{
  analysisId: string;
  outdated: boolean;
  refresh: Readonly<{ eligible: boolean }>;
  routeVersion: number;
  provider: Readonly<{
    attribution: Readonly<{ licenseUrl: string | null; required: boolean }>;
    confidence: number | null;
    confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW' | 'UNAVAILABLE' | null;
    confidenceReasons: readonly string[];
    effectiveWindLimitMps: number;
    coverage: Readonly<{
      failedSampleCount: number;
      minimumRatio: number | null;
      sampleCount: number;
      staleSampleCount: number;
      successSampleCount: number;
      usableSampleCount: number;
      usableSampleRatio: number | null;
    }>;
    freshness: ProviderFreshnessStatus | null;
    name: string | null;
    rulesVersion: string | null;
    samplingStrategyVersion: string | null;
    state: WeatherProviderState;
    status: WeatherProviderStatus;
  }>;
  findings: readonly Readonly<{
    code: string;
    isBlocker: boolean;
    measuredValue: number | string | null;
    message: string;
    recommendation: string | null;
    sampleKey: string | null;
    severity: string;
    threshold: number | null;
  }>[];
  samples: readonly Readonly<{
    cacheHit: boolean;
    condition: string | null;
    expiresAt: string | null;
    failureCode: string | null;
    forecastAt: string | null;
    fetchedAt: string | null;
    freshness: 'FRESH' | 'STALE_FALLBACK' | 'UNAVAILABLE';
    latitude: number | null;
    longitude: number | null;
    precipitationAmountMillimeters: number | null;
    precipitationProbabilityPercent: number | null;
    sampleKey: string;
    sampleType: WeatherSampleType;
    segmentIndex: number | null;
    staleAgeSeconds: number | null;
    status: WeatherSampleStatus;
    targetAt: string;
    temperatureCelsius: number | null;
    visibilityMeters: number | null;
    waypointOrder: number | null;
    windDirectionDegrees: number | null;
    windGustMetersPerSecond: number | null;
    windSpeedMetersPerSecond: number | null;
  }>[];
}>;

@Injectable()
export class WeatherAnalysisReadService {
  public constructor(private readonly dataSource: DataSource) {}

  public async getOwned(
    principal: AuthenticatedPrincipal,
    analysisId: string,
  ): Promise<WeatherAnalysisResponse> {
    const analysis = await this.dataSource
      .getRepository(FlightAnalysis)
      .createQueryBuilder('analysis')
      .innerJoinAndSelect('analysis.flightPlan', 'flightPlan')
      .where('analysis.id = :analysisId', { analysisId })
      .andWhere('flightPlan.owner_id = :ownerId', { ownerId: principal.userId })
      .getOne();
    if (analysis === null) throw new FlightPlanNotFoundException();

    const [provider, samples, findings] = await Promise.all([
      this.dataSource.getRepository(AnalysisProviderSnapshot).findOne({
        where: { flightAnalysisId: analysis.id, providerType: AnalysisProviderType.WEATHER },
      }),
      this.dataSource.getRepository(AnalysisWeatherSnapshot).find({
        order: { targetAt: 'ASC', sampleKey: 'ASC' },
        where: { flightAnalysisId: analysis.id },
      }),
      this.dataSource.getRepository(RiskFinding).find({
        order: { id: 'ASC' },
        where: { flightAnalysisId: analysis.id, findingMetadataVersion: 'weather-rules-mvp-v1' },
      }),
    ]);
    const quality = provider?.qualityMetadata;
    const coverage = provider?.coverageMetadata;
    const homeSample = samples.find((sample) => sample.sampleType === WeatherSampleType.HOME);
    const sourceMetadata = homeSample === undefined ? {} : metadataValues(homeSample);
    const outdated = analysis.routeVersion !== analysis.flightPlan.routeVersion;
    const refreshEligible =
      analysis.status === FlightAnalysisStatus.COMPLETED &&
      !outdated &&
      (analysis.flightPlan.status === FlightPlanStatus.ANALYZED ||
        analysis.flightPlan.status === FlightPlanStatus.READY);

    return {
      analysisId: analysis.id,
      findings: findings.map((finding) => this.finding(finding)),
      outdated,
      provider: {
        attribution: {
          licenseUrl: stringOrNull(sourceMetadata.licenseUrl),
          required: quality?.attributionRequired === true,
        },
        confidence: quality?.confidence ?? null,
        confidenceLevel: quality?.confidenceLevel ?? null,
        confidenceReasons: quality?.confidenceReasons ?? [],
        effectiveWindLimitMps: analysis.inputSnapshot.drone.effectiveSpecifications.maxWindSpeedMps,
        coverage: {
          failedSampleCount: samples.filter(
            (sample) =>
              sample.status === WeatherSampleStatus.FAILED ||
              sample.status === WeatherSampleStatus.UNSUPPORTED,
          ).length,
          minimumRatio: coverage?.minimumCoverageRatio ?? null,
          sampleCount: coverage?.sampleCount ?? samples.length,
          staleSampleCount: samples.filter(
            (sample) => sample.status === WeatherSampleStatus.STALE_FALLBACK,
          ).length,
          successSampleCount: samples.filter(
            (sample) => sample.status === WeatherSampleStatus.SUCCESS,
          ).length,
          usableSampleCount: coverage?.usableSampleCount ?? 0,
          usableSampleRatio: coverage?.usableSampleRatio ?? null,
        },
        freshness: provider?.freshnessStatus ?? null,
        name: provider?.providerName ?? null,
        rulesVersion: quality?.rulesVersion ?? null,
        samplingStrategyVersion: quality?.samplingStrategyVersion ?? null,
        state: providerState(analysis, provider),
        status: providerStatus(provider),
      },
      refresh: { eligible: refreshEligible },
      routeVersion: analysis.routeVersion,
      samples: samples.map((sample) => this.sample(sample)),
    };
  }

  private finding(finding: RiskFinding): WeatherAnalysisResponse['findings'][number] {
    const weather = finding.sourceMetadata?.weather;
    return {
      code: finding.code,
      isBlocker: finding.isBlocker,
      measuredValue: weather?.conditionValue ?? null,
      message: finding.message,
      recommendation: finding.recommendation,
      sampleKey: findingSampleKey(finding),
      severity: finding.severity,
      threshold: weather?.threshold ?? null,
    };
  }

  private sample(sample: AnalysisWeatherSnapshot): WeatherAnalysisResponse['samples'][number] {
    const conditions = conditionValues(sample);
    const quality = sample.qualityMetadata;
    return {
      cacheHit: sample.cacheHit,
      condition: isRecord(conditions.condition)
        ? stringOrNull(conditions.condition.category)
        : null,
      expiresAt: sample.expiresAt?.toISOString() ?? null,
      failureCode: sample.failureCode,
      forecastAt: sample.forecastAt?.toISOString() ?? null,
      fetchedAt: sample.fetchedAt?.toISOString() ?? null,
      freshness:
        sample.status === WeatherSampleStatus.STALE_FALLBACK
          ? 'STALE_FALLBACK'
          : sample.normalizedPayload === null
            ? 'UNAVAILABLE'
            : 'FRESH',
      latitude: numberColumn(sample.latitude),
      longitude: numberColumn(sample.longitude),
      precipitationAmountMillimeters: numberOrNull(conditions.precipitationAmountMillimeters),
      precipitationProbabilityPercent: numberOrNull(conditions.precipitationProbabilityPercent),
      sampleKey: sample.sampleKey,
      sampleType: sample.sampleType,
      segmentIndex: sample.segmentIndex,
      staleAgeSeconds: numberOrNull(quality.staleAgeSeconds),
      status: sample.status,
      targetAt: sample.targetAt.toISOString(),
      temperatureCelsius: numberOrNull(conditions.temperatureCelsius),
      visibilityMeters: numberOrNull(conditions.visibilityMeters),
      waypointOrder: sample.waypointOrder,
      windDirectionDegrees: numberOrNull(conditions.windDirectionDegrees),
      windGustMetersPerSecond: numberOrNull(conditions.windGustMetersPerSecond),
      windSpeedMetersPerSecond: numberOrNull(conditions.windSpeedMetersPerSecond),
    };
  }
}
