import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { DataSource, type EntityManager, type Repository } from 'typeorm';

import { weatherConfig } from '@api/config/weather.config';
import { sha256CanonicalJson } from '@api/modules/analyses/canonical-json';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import {
  AnalysisProviderType,
  ProviderFreshnessStatus,
} from '@api/modules/analyses/entities/analysis.enums';
import {
  AnalysisWeatherSnapshot,
  WeatherSampleStatus,
  WeatherSampleType,
} from '@api/modules/analyses/entities/analysis-weather-snapshot.entity';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';

import { WeatherCacheService, type WeatherCacheResult } from './weather-cache.service';
import { WeatherProviderError } from './weather-provider.error';
import { type NormalizedWeatherSnapshot, type WeatherProvider } from './weather-provider.contract';
import { ACTIVE_WEATHER_PROVIDER } from './weather-provider.registry';
import { WeatherSamplingService, type WeatherSamplePoint } from './weather-sampling.service';
import { classifyWeatherCoverageFailure } from './weather-analysis-failure';

const WEATHER_DATA_VERSION = 'weather-normalized-mvp-v2';

export class WeatherAnalysisError extends Error {
  public constructor(
    public readonly code: string,
    public readonly retryable: boolean,
    options?: ErrorOptions,
  ) {
    super(code, options);
    this.name = 'WeatherAnalysisError';
  }
}

export type WeatherAnalysisSummary = Readonly<{
  cacheHits: number;
  cacheMisses: number;
  coverageRatio: number;
  sampleCount: number;
  staleFallbacks: number;
  usableSampleCount: number;
}>;

type WeatherSampleResult = Readonly<{
  errorCode: string | null;
  result: WeatherCacheResult | null;
  sample: WeatherSamplePoint;
  status: WeatherSampleStatus;
}>;

function date(value: string): Date {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    throw new WeatherAnalysisError('WEATHER_FORECAST_FETCH_FAILED', false);
  }
  return parsed;
}

function decimal(value: number): string {
  return value.toFixed(7);
}

function payload(snapshot: NormalizedWeatherSnapshot): Record<string, unknown> {
  return JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>;
}

function fields(snapshot: NormalizedWeatherSnapshot): readonly string[] {
  return Object.entries(snapshot.conditions)
    .filter(([, value]) => value !== null)
    .map(([key]) => key)
    .toSorted();
}

function statusFor(result: WeatherCacheResult): WeatherSampleStatus {
  if (result.staleFallback) return WeatherSampleStatus.STALE_FALLBACK;
  if (
    result.snapshot.conditions.windSpeedMetersPerSecond === null &&
    result.snapshot.conditions.windGustMetersPerSecond === null
  ) {
    return WeatherSampleStatus.MISSING_FIELDS;
  }
  return WeatherSampleStatus.SUCCESS;
}

function errorStatus(error: unknown): WeatherSampleStatus {
  return error instanceof WeatherProviderError && error.code === 'WEATHER_FORECAST_TIME_UNSUPPORTED'
    ? WeatherSampleStatus.UNSUPPORTED
    : WeatherSampleStatus.FAILED;
}

function errorCode(error: unknown): string {
  if (error instanceof WeatherProviderError) return error.code;
  return 'WEATHER_FORECAST_FETCH_FAILED';
}

function isUsable(status: WeatherSampleStatus): boolean {
  return status !== WeatherSampleStatus.FAILED && status !== WeatherSampleStatus.UNSUPPORTED;
}

@Injectable()
export class WeatherAnalysisService {
  public constructor(
    private readonly dataSource: DataSource,
    private readonly cache: WeatherCacheService,
    private readonly sampling: WeatherSamplingService,
    @Inject(ACTIVE_WEATHER_PROVIDER) private readonly provider: WeatherProvider,
    @Inject(weatherConfig.KEY) private readonly config: ConfigType<typeof weatherConfig>,
  ) {}

  public async collect(
    analysis: FlightAnalysis,
    options: Readonly<{ bypassFreshCache?: boolean }> = {},
  ): Promise<WeatherAnalysisSummary> {
    const prior = await this.dataSource.getRepository(AnalysisProviderSnapshot).count({
      where: { flightAnalysisId: analysis.id, providerType: AnalysisProviderType.WEATHER },
    });
    if (prior > 0) {
      const sampleCount = await this.dataSource
        .getRepository(AnalysisWeatherSnapshot)
        .count({ where: { flightAnalysisId: analysis.id } });
      return {
        cacheHits: 0,
        cacheMisses: 0,
        coverageRatio: 1,
        sampleCount,
        staleFallbacks: 0,
        usableSampleCount: sampleCount,
      };
    }
    const samples = this.sampling.select(analysis, this.config.maxSamplePoints, this.provider.name);
    if (samples.length === 0) {
      throw new WeatherAnalysisError('WEATHER_SAMPLE_SELECTION_FAILED', false);
    }
    const results = await this.mapLimited(samples, (sample) =>
      this.collectSample(analysis, sample, options.bypassFreshCache === true),
    );
    const usable = results.filter((result) => isUsable(result.status));
    const coverageRatio = usable.length / results.length;
    const homeUsable = results.some(
      (result) => result.sample.sampleType === WeatherSampleType.HOME && isUsable(result.status),
    );

    try {
      await this.dataSource.transaction((manager) =>
        this.persist(manager, analysis, results, coverageRatio, homeUsable),
      );
    } catch (error: unknown) {
      if (error instanceof WeatherAnalysisError) throw error;
      throw new WeatherAnalysisError('WEATHER_SNAPSHOT_PERSISTENCE_FAILED', true, { cause: error });
    }

    const summary = {
      cacheHits: results.filter((result) => result.result?.cacheHit === true).length,
      cacheMisses: results.filter((result) => result.result?.cacheHit === false).length,
      coverageRatio,
      sampleCount: results.length,
      staleFallbacks: results.filter(
        (result) => result.status === WeatherSampleStatus.STALE_FALLBACK,
      ).length,
      usableSampleCount: usable.length,
    };
    if (!homeUsable || coverageRatio < this.config.minSampleCoverageRatio) {
      const failure = classifyWeatherCoverageFailure(
        results.filter((result) => !isUsable(result.status)).map((result) => result.errorCode),
      );
      throw new WeatherAnalysisError(failure.code, failure.retryable);
    }
    return summary;
  }

  private async collectSample(
    analysis: FlightAnalysis,
    sample: WeatherSamplePoint,
    bypassFreshCache: boolean,
  ): Promise<WeatherSampleResult> {
    try {
      const result = await this.cache.getOrFetch({
        bypassFreshCache,
        providerName: this.provider.name,
        providerVersion: 'forecast-api-v1',
        request: {
          correlationId: `analysis-${analysis.id}`,
          location: { latitude: sample.latitude, longitude: sample.longitude },
          targetForecastAt: sample.targetAt,
        },
        fetch: () =>
          this.provider.fetchForecast({
            correlationId: `analysis-${analysis.id}`,
            location: { latitude: sample.latitude, longitude: sample.longitude },
            targetForecastAt: sample.targetAt,
          }),
      });
      return { errorCode: null, result, sample, status: statusFor(result) };
    } catch (error: unknown) {
      return { errorCode: errorCode(error), result: null, sample, status: errorStatus(error) };
    }
  }

  private async persist(
    manager: EntityManager,
    analysis: FlightAnalysis,
    results: readonly WeatherSampleResult[],
    coverageRatio: number,
    homeUsable: boolean,
  ): Promise<void> {
    const repository = manager.getRepository(AnalysisWeatherSnapshot);
    await repository.save(
      results.map((entry) => this.weatherSnapshot(repository, analysis.id, entry)),
    );

    const usable = results.filter((entry) => entry.result !== null);
    const snapshots = usable
      .map((entry) => entry.result?.snapshot)
      .filter((value): value is NormalizedWeatherSnapshot => value !== undefined);
    const forecastTimes = snapshots.map((snapshot) => date(snapshot.metadata.forecastAt).getTime());
    const fetchedTimes = snapshots.map((snapshot) => date(snapshot.metadata.fetchedAt).getTime());
    const expiryTimes = snapshots.map((snapshot) =>
      date(snapshot.metadata.expiresAt ?? '').getTime(),
    );
    const staleCount = results.filter(
      (entry) => entry.status === WeatherSampleStatus.STALE_FALLBACK,
    ).length;
    const status =
      homeUsable && coverageRatio >= this.config.minSampleCoverageRatio
        ? coverageRatio === 1
          ? 'SUCCEEDED'
          : 'PARTIAL'
        : 'FAILED';
    const providerRepository = manager.getRepository(AnalysisProviderSnapshot);
    await providerRepository.save(
      providerRepository.create({
        coverageMetadata: {
          cacheHitCount: results.filter((entry) => entry.result?.cacheHit === true).length,
          cacheMissCount: results.filter((entry) => entry.result?.cacheHit === false).length,
          homeAvailable: homeUsable,
          minimumCoverageRatio: this.config.minSampleCoverageRatio,
          sampleCount: results.length,
          status,
          usableSampleCount: usable.length,
          usableSampleRatio: coverageRatio,
        },
        dataVersion: WEATHER_DATA_VERSION,
        expiresAt: expiryTimes.length === 0 ? null : new Date(Math.min(...expiryTimes)),
        fetchedAt: fetchedTimes.length === 0 ? null : new Date(Math.min(...fetchedTimes)),
        flightAnalysisId: analysis.id,
        forecastAt: forecastTimes.length === 0 ? null : new Date(Math.min(...forecastTimes)),
        freshnessStatus:
          staleCount > 0 ? ProviderFreshnessStatus.STALE : ProviderFreshnessStatus.FRESH,
        providerName: this.provider.name,
        providerType: AnalysisProviderType.WEATHER,
        providerVersion: snapshots[0]?.metadata.providerVersion ?? null,
        qualityMetadata: {
          attributionRequired: true,
          normalizedSchemaVersion: WEATHER_DATA_VERSION,
          samplingStrategyVersion: results[0]?.sample.strategyVersion ?? 'weather-sampling-mvp-v1',
          staleFallbackCount: staleCount,
        },
        requestReferenceId: null,
        sourceKey: sha256CanonicalJson({
          analysisId: analysis.id,
          provider: this.provider.name,
          strategy: 'weather-sampling-mvp-v1',
        }),
        sourceVersion: 'forecast-api-v1',
        validAt: date(analysis.inputSnapshot.route.scheduledAt),
      }),
    );
  }

  private weatherSnapshot(
    repository: Repository<AnalysisWeatherSnapshot>,
    analysisId: string,
    entry: WeatherSampleResult,
  ): AnalysisWeatherSnapshot {
    const result = entry.result;
    const snapshot = result?.snapshot;
    if (result === null || snapshot === undefined) {
      return repository.create({
        cacheHit: false,
        expiresAt: null,
        failureCode: entry.errorCode,
        fetchedAt: null,
        flightAnalysisId: analysisId,
        forecastAt: null,
        latitude: decimal(entry.sample.latitude),
        longitude: decimal(entry.sample.longitude),
        normalizedPayload: null,
        providerName: this.provider.name,
        providerVersion: 'forecast-api-v1',
        qualityMetadata: { cacheKeyVersion: 'm7-weather-cache-v1', status: entry.status },
        sampleKey: entry.sample.sampleKey,
        sampleType: entry.sample.sampleType,
        segmentIndex: entry.sample.segmentIndex,
        status: entry.status,
        targetAt: date(entry.sample.targetAt),
        waypointOrder: entry.sample.waypointOrder,
        waypointType: entry.sample.waypointType,
      });
    }
    return repository.create({
      cacheHit: result?.cacheHit ?? false,
      expiresAt: date(snapshot.metadata.expiresAt ?? ''),
      failureCode: entry.errorCode,
      fetchedAt: date(snapshot.metadata.fetchedAt),
      flightAnalysisId: analysisId,
      forecastAt: date(snapshot.metadata.forecastAt),
      latitude: decimal(entry.sample.latitude),
      longitude: decimal(entry.sample.longitude),
      normalizedPayload: payload(snapshot),
      providerName: snapshot.metadata.provider,
      providerVersion: snapshot.metadata.providerVersion,
      qualityMetadata: {
        cacheKeyVersion: result.cacheKeyVersion,
        cacheRetrievedAt: result.cacheReadAt,
        fieldsAvailable: fields(snapshot),
        forecastLeadSeconds: Math.round(
          (date(snapshot.metadata.forecastAt).getTime() -
            date(snapshot.metadata.fetchedAt).getTime()) /
            1_000,
        ),
        selectionOffsetMinutes: snapshot.metadata.selectionOffsetMinutes,
        staleAgeSeconds: result.staleAgeSeconds,
        strategyVersion: entry.sample.strategyVersion,
      },
      sampleKey: entry.sample.sampleKey,
      sampleType: entry.sample.sampleType,
      segmentIndex: entry.sample.segmentIndex,
      status: entry.status,
      targetAt: date(entry.sample.targetAt),
      waypointOrder: entry.sample.waypointOrder,
      waypointType: entry.sample.waypointType,
    });
  }

  private async mapLimited<T, R>(
    values: readonly T[],
    map: (value: T) => Promise<R>,
  ): Promise<readonly R[]> {
    const results: R[] = [];
    let cursor = 0;
    const worker = async (): Promise<void> => {
      for (;;) {
        const index = cursor++;
        if (index >= values.length) return;
        results[index] = await map(values[index]);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(this.config.fetchConcurrency, values.length) }, () => worker()),
    );
    return results;
  }
}
