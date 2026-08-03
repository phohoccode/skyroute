import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';

import { weatherConfig } from '@api/config/weather.config';
import type {
  ProviderCoverageMetadata,
  ProviderQualityMetadata,
  RiskFindingLocationMetadata,
  RiskFindingSourceMetadata,
} from '@api/modules/analyses/analysis-snapshot.contract';
import { sha256CanonicalJson } from '@api/modules/analyses/canonical-json';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import {
  AnalysisProviderType,
  RiskFindingSeverity,
} from '@api/modules/analyses/entities/analysis.enums';
import { AnalysisSegment } from '@api/modules/analyses/entities/analysis-segment.entity';
import {
  AnalysisWeatherSnapshot,
  WeatherSampleStatus,
  WeatherSampleType,
} from '@api/modules/analyses/entities/analysis-weather-snapshot.entity';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';
import {
  SAFETY_FINDING_CODES,
  type SafetyFindingCode,
} from '@api/modules/analyses/finding-code.catalog';
import { RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL } from '@api/modules/restricted-zones/restricted-zone-geometry';

import { calculateWeatherConfidence, type WeatherConfidence } from './weather-confidence.service';

export const WEATHER_RULES_VERSION = 'weather-rules-mvp-v1';

type WeatherFinding = Readonly<{
  code: Extract<SafetyFindingCode, `WEATHER_${string}`>;
  isBlocker: boolean;
  message: string;
  recommendation: string;
  sample: AnalysisWeatherSnapshot | null;
  severity: RiskFindingSeverity;
  threshold: number | null;
  value: number | string | null;
}>;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

function conditions(snapshot: AnalysisWeatherSnapshot): Readonly<Record<string, unknown>> | null {
  if (!isRecord(snapshot.normalizedPayload)) return null;
  const value = snapshot.normalizedPayload.conditions;
  return isRecord(value) ? value : null;
}

function numberCondition(snapshot: AnalysisWeatherSnapshot, name: string): number | null {
  const value = conditions(snapshot)?.[name];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function category(snapshot: AnalysisWeatherSnapshot): string | null {
  const value = conditions(snapshot)?.condition;
  return isRecord(value) && typeof value.category === 'string' ? value.category : null;
}

function sourceMetadata(finding: WeatherFinding, evaluatedAt: Date): RiskFindingSourceMetadata {
  return {
    dataVersion: 'weather-normalized-mvp-v2',
    providerName: finding.sample?.providerName ?? 'OPEN_METEO',
    providerVersion: finding.sample?.providerVersion ?? 'forecast-api-v1',
    weather: {
      cacheStatus:
        finding.sample?.status === WeatherSampleStatus.STALE_FALLBACK ? 'STALE_FALLBACK' : 'FRESH',
      conditionValue: finding.value,
      evaluatedAt: evaluatedAt.toISOString(),
      forecastAt: finding.sample?.forecastAt?.toISOString() ?? null,
      rulesVersion: WEATHER_RULES_VERSION,
      sampleKey: finding.sample?.sampleKey ?? 'analysis-summary',
      targetAt: finding.sample?.targetAt.toISOString() ?? evaluatedAt.toISOString(),
      threshold: finding.threshold,
    },
  };
}

function locationMetadata(
  sample: AnalysisWeatherSnapshot | null,
): RiskFindingLocationMetadata | null {
  if (sample === null) return null;
  return {
    locationKind: 'WEATHER_SAMPLE',
    segmentIndex: sample.segmentIndex ?? undefined,
    waypointOrder: sample.waypointOrder ?? undefined,
  };
}

function findingKey(analysisId: string, finding: WeatherFinding): string {
  return sha256CanonicalJson({
    analysisId,
    code: finding.code,
    rulesVersion: WEATHER_RULES_VERSION,
    sampleKey: finding.sample?.sampleKey ?? 'analysis-summary',
    value: finding.value,
  });
}

@Injectable()
export class WeatherEvaluationService {
  public constructor(
    private readonly dataSource: DataSource,
    @Inject(weatherConfig.KEY) private readonly config: ConfigType<typeof weatherConfig>,
  ) {}

  public async evaluate(
    analysis: FlightAnalysis,
  ): Promise<Readonly<{ confidence: WeatherConfidence; findingCount: number }>> {
    return this.dataSource.transaction(async (manager) => {
      const snapshots = await manager.getRepository(AnalysisWeatherSnapshot).find({
        order: { targetAt: 'ASC', id: 'ASC' },
        where: { flightAnalysisId: analysis.id },
      });
      const provider = await manager.getRepository(AnalysisProviderSnapshot).findOne({
        where: { flightAnalysisId: analysis.id, providerType: AnalysisProviderType.WEATHER },
      });
      if (provider === null || snapshots.length === 0)
        throw new Error('WEATHER_RESULTS_UNAVAILABLE');
      const prior = await manager.getRepository(RiskFinding).count({
        where: { flightAnalysisId: analysis.id, findingMetadataVersion: WEATHER_RULES_VERSION },
      });
      const homeAvailable = snapshots.some(
        (sample) =>
          sample.sampleType === WeatherSampleType.HOME &&
          sample.status !== WeatherSampleStatus.FAILED &&
          sample.status !== WeatherSampleStatus.UNSUPPORTED,
      );
      const confidence = calculateWeatherConfidence({
        evaluatedAt: new Date(),
        homeAvailable,
        samples: snapshots,
      });
      if (prior === 0) {
        const segments = await manager.getRepository(AnalysisSegment).find({
          where: { flightAnalysisId: analysis.id },
        });
        const segmentByIndex = new Map(segments.map((segment) => [segment.segmentIndex, segment]));
        const findings = this.findings(analysis, snapshots, confidence);
        for (const finding of findings) {
          await this.persistFinding(manager, analysis.id, finding, segmentByIndex, new Date());
        }
        this.updateProvider(provider, confidence, snapshots, homeAvailable);
        await manager.getRepository(AnalysisProviderSnapshot).save(provider);
        return { confidence, findingCount: findings.length };
      }
      this.updateProvider(provider, confidence, snapshots, homeAvailable);
      await manager.getRepository(AnalysisProviderSnapshot).save(provider);
      return { confidence, findingCount: prior };
    });
  }

  private findings(
    analysis: FlightAnalysis,
    snapshots: readonly AnalysisWeatherSnapshot[],
    confidence: WeatherConfidence,
  ): readonly WeatherFinding[] {
    const limit = analysis.inputSnapshot.drone.effectiveSpecifications.maxWindSpeedMps;
    const findings: WeatherFinding[] = [];
    for (const sample of snapshots) {
      if (
        sample.status === WeatherSampleStatus.FAILED ||
        sample.status === WeatherSampleStatus.UNSUPPORTED
      )
        continue;
      const sustained = numberCondition(sample, 'windSpeedMetersPerSecond');
      const gust = numberCondition(sample, 'windGustMetersPerSecond');
      findings.push(...this.windFindings(sample, sustained, limit, 'WEATHER_WIND'));
      // The MVP captures no separate gust specification, so gust uses the same effective wind limit.
      findings.push(...this.windFindings(sample, gust, limit, 'WEATHER_GUST'));
      const precipitation = numberCondition(sample, 'precipitationAmountMillimeters');
      const probability = numberCondition(sample, 'precipitationProbabilityPercent');
      const weatherCategory = category(sample);
      if (
        (precipitation !== null && precipitation >= this.config.precipitationWarningMillimeters) ||
        (probability !== null &&
          probability >= this.config.precipitationWarningProbabilityPercent) ||
        weatherCategory === 'RAIN' ||
        weatherCategory === 'SNOW' ||
        weatherCategory === 'THUNDERSTORM'
      ) {
        findings.push({
          code: SAFETY_FINDING_CODES.WEATHER_PRECIPITATION_ADVISORY,
          isBlocker: false,
          message: 'Precipitation is forecast near this route sample.',
          recommendation:
            'Review current weather and the aircraft operating guidance before flight.',
          sample,
          severity: RiskFindingSeverity.WARNING,
          threshold: this.config.precipitationWarningMillimeters,
          value: precipitation ?? probability ?? weatherCategory,
        });
      }
      const visibility = numberCondition(sample, 'visibilityMeters');
      if (visibility !== null && visibility < this.config.lowVisibilityWarningMeters) {
        findings.push({
          code: SAFETY_FINDING_CODES.WEATHER_LOW_VISIBILITY_ADVISORY,
          isBlocker: false,
          message: 'Low visibility is forecast near this route sample.',
          recommendation:
            'Confirm visual conditions before flight and postpone if visibility is unsuitable.',
          sample,
          severity: RiskFindingSeverity.WARNING,
          threshold: this.config.lowVisibilityWarningMeters,
          value: visibility,
        });
      }
    }
    const degraded = snapshots.filter((sample) => sample.status !== WeatherSampleStatus.SUCCESS);
    if (degraded.length > 0) {
      findings.push({
        code: SAFETY_FINDING_CODES.WEATHER_DATA_QUALITY_REDUCED,
        isBlocker: false,
        message:
          'Some weather samples were stale, unavailable, unsupported, or missing required fields.',
        recommendation: 'Refresh this analysis closer to departure and verify local conditions.',
        sample: null,
        severity: RiskFindingSeverity.WARNING,
        threshold: null,
        value: degraded.length,
      });
    }
    if (confidence.level === 'LOW' || confidence.level === 'UNAVAILABLE') {
      findings.push({
        code: SAFETY_FINDING_CODES.WEATHER_CONFIDENCE_LOW,
        isBlocker: false,
        message: 'Weather confidence is reduced for this analysis.',
        recommendation: 'Refresh this analysis closer to departure and verify local conditions.',
        sample: null,
        severity: RiskFindingSeverity.WARNING,
        threshold: null,
        value: confidence.score,
      });
    }
    return findings;
  }

  private windFindings(
    sample: AnalysisWeatherSnapshot,
    value: number | null,
    limit: number,
    kind: 'WEATHER_WIND' | 'WEATHER_GUST',
  ): readonly WeatherFinding[] {
    if (value === null) return [];
    const subject = kind === 'WEATHER_GUST' ? 'Wind gusts' : 'Wind';
    const verb = kind === 'WEATHER_GUST' ? 'exceed' : 'exceeds';
    const codes =
      kind === 'WEATHER_GUST'
        ? {
            approaching: SAFETY_FINDING_CODES.WEATHER_GUST_LIMIT_APPROACHING,
            exceeded: SAFETY_FINDING_CODES.WEATHER_GUST_LIMIT_EXCEEDED,
          }
        : {
            approaching: SAFETY_FINDING_CODES.WEATHER_WIND_LIMIT_APPROACHING,
            exceeded: SAFETY_FINDING_CODES.WEATHER_WIND_LIMIT_EXCEEDED,
          };
    if (value > limit) {
      return [
        {
          code: codes.exceeded,
          isBlocker: true,
          message: `${subject} ${verb} the drone's effective wind limit.`,
          recommendation: 'Change the scheduled time or route, then run a new analysis.',
          sample,
          severity: RiskFindingSeverity.CRITICAL,
          threshold: limit,
          value,
        },
      ];
    }
    if (value >= limit * this.config.windWarningRatio) {
      return [
        {
          code: codes.approaching,
          isBlocker: false,
          message: `${subject} ${kind === 'WEATHER_GUST' ? 'are' : 'is'} approaching the drone's effective wind limit.`,
          recommendation:
            'Review conditions near departure and consider a more suitable flight time.',
          sample,
          severity: RiskFindingSeverity.WARNING,
          threshold: limit * this.config.windWarningRatio,
          value,
        },
      ];
    }
    return [];
  }

  private updateProvider(
    provider: AnalysisProviderSnapshot,
    confidence: WeatherConfidence,
    snapshots: readonly AnalysisWeatherSnapshot[],
    homeAvailable: boolean,
  ): void {
    provider.qualityMetadata = {
      ...(provider.qualityMetadata ?? {}),
      confidence: confidence.score ?? undefined,
      confidenceLevel: confidence.level,
      confidenceReasons: confidence.reasons,
      rulesVersion: WEATHER_RULES_VERSION,
    } satisfies ProviderQualityMetadata;
    provider.coverageMetadata = {
      ...(provider.coverageMetadata ?? {}),
      homeAvailable,
      sampleStatusCounts: Object.fromEntries(
        Object.values(WeatherSampleStatus).map((status) => [
          status,
          snapshots.filter((sample) => sample.status === status).length,
        ]),
      ),
    } satisfies ProviderCoverageMetadata;
  }

  private async persistFinding(
    manager: EntityManager,
    analysisId: string,
    finding: WeatherFinding,
    segmentByIndex: ReadonlyMap<number, AnalysisSegment>,
    evaluatedAt: Date,
  ): Promise<void> {
    const point =
      finding.sample === null
        ? null
        : `POINT(${finding.sample.longitude} ${finding.sample.latitude})`;
    const segment =
      finding.sample?.segmentIndex === null || finding.sample?.segmentIndex === undefined
        ? null
        : (segmentByIndex.get(finding.sample.segmentIndex) ?? null);
    const values = [
      analysisId,
      segment?.id ?? null,
      finding.code,
      findingKey(analysisId, finding),
      WEATHER_RULES_VERSION,
      finding.severity,
      finding.isBlocker,
      finding.message,
      finding.recommendation,
      JSON.stringify(sourceMetadata(finding, evaluatedAt)),
      point,
      JSON.stringify(locationMetadata(finding.sample)),
    ];
    if (point === null) {
      await manager.query(
        'INSERT INTO `risk_findings` (`flight_analysis_id`, `analysis_segment_id`, `code`, `finding_key`, `finding_metadata_version`, `severity`, `is_blocker`, `message`, `recommendation`, `source_metadata`, `location`, `location_metadata`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)',
        values.filter((_, index) => index !== 10),
      );
      return;
    }
    await manager.query(
      `INSERT INTO \`risk_findings\` (\`flight_analysis_id\`, \`analysis_segment_id\`, \`code\`, \`finding_key\`, \`finding_metadata_version\`, \`severity\`, \`is_blocker\`, \`message\`, \`recommendation\`, \`source_metadata\`, \`location\`, \`location_metadata\`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${RESTRICTED_ZONE_GEOMETRY_FROM_WKT_SQL}, ?)`,
      values,
    );
  }
}
