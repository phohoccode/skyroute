import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { sha256CanonicalJson } from '@api/modules/analyses/canonical-json';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';

import { AnalysisRuleResult } from './entities/analysis-rule-result.entity';
import { AnalysisSafetyEvaluation } from './entities/analysis-safety-evaluation.entity';
import { SafetyRule } from './entities/safety-rule.entity';
import { SafetyRuleSet } from './entities/safety-rule-set.entity';
import { FindingEvidenceValidator } from './finding-evidence-validator.service';
import { FindingNormalizer, type NormalizedFinding } from './finding-normalizer.service';
import { SafetyRuleEvaluationError } from './safety-rule.errors';
import { SafetyRuleResolver } from './safety-rule-resolver.service';
import { SAFETY_RULE_ENGINE_VERSION, type SafetyRuleEvaluatorKey } from './safety-rule.types';

type EvaluationResult = Readonly<{
  blocker: boolean;
  finding: NormalizedFinding;
  rule: SafetyRule;
}>;

export type HardRuleEvaluationSummary = Readonly<{
  analysisId: string;
  blockerCount: number;
  hasBlockers: boolean;
  matchedRuleCount: number;
  ruleSetHash: string;
  ruleSetVersion: string;
}>;

function record(value: unknown): Readonly<Record<string, unknown>> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : null;
}

function isMatched(
  key: SafetyRuleEvaluatorKey,
  finding: NormalizedFinding,
  raw: RiskFinding,
): boolean {
  const first = finding.measuredValues[0];
  switch (key) {
    case 'RESTRICTED_ZONE_PROHIBITED_INTERSECTION': {
      const source = record(raw.sourceMetadata)?.restrictedZone;
      const zone = record(source);
      return (
        finding.code === 'RESTRICTED_ZONE_INTERSECTION_PROHIBITED' &&
        raw.isBlocker &&
        zone?.zoneType === 'PROHIBITED' &&
        finding.location.type === 'SEGMENT'
      );
    }
    case 'WEATHER_SUSTAINED_WIND_LIMIT':
      return (
        finding.code === 'WEATHER_WIND_LIMIT_EXCEEDED' &&
        raw.isBlocker &&
        first?.value > first.threshold
      );
    case 'WEATHER_GUST_LIMIT':
      return (
        finding.code === 'WEATHER_GUST_LIMIT_EXCEEDED' &&
        raw.isBlocker &&
        first?.value > first.threshold
      );
    case 'BATTERY_CAPACITY':
      return (
        finding.code === 'BATTERY_UPPER_CONSUMPTION_EXCEEDS_CAPACITY' &&
        raw.isBlocker &&
        first?.value > first.threshold
      );
    case 'BATTERY_RETURN_RESERVE':
      return (
        finding.code === 'BATTERY_RETURN_RESERVE_NOT_MET' &&
        raw.isBlocker &&
        first?.value < first.threshold
      );
  }
}

function isKnownEvaluator(value: string): value is SafetyRuleEvaluatorKey {
  return [
    'RESTRICTED_ZONE_PROHIBITED_INTERSECTION',
    'WEATHER_SUSTAINED_WIND_LIMIT',
    'WEATHER_GUST_LIMIT',
    'BATTERY_CAPACITY',
    'BATTERY_RETURN_RESERVE',
  ].includes(value);
}

@Injectable()
export class SafetyHardRuleEvaluator {
  public constructor(
    private readonly dataSource: DataSource,
    private readonly resolver: SafetyRuleResolver,
    private readonly normalizer: FindingNormalizer,
    private readonly evidence: FindingEvidenceValidator,
  ) {}

  public async evaluate(analysis: FlightAnalysis): Promise<HardRuleEvaluationSummary> {
    const prior = await this.dataSource.getRepository(AnalysisSafetyEvaluation).findOne({
      where: { flightAnalysisId: analysis.id },
    });
    if (prior?.status === 'HARD_RULES_COMPLETED' || prior?.status === 'COMPLETED') {
      return {
        analysisId: analysis.id,
        blockerCount: prior.blockerCount,
        hasBlockers: prior.hasBlockers,
        matchedRuleCount: prior.matchedRuleCount,
        ruleSetHash: prior.ruleSetHash,
        ruleSetVersion: prior.ruleSetVersion,
      };
    }
    try {
      return await this.dataSource.transaction((manager) =>
        this.evaluateWithManager(manager, analysis),
      );
    } catch (error: unknown) {
      const failure =
        error instanceof SafetyRuleEvaluationError
          ? error
          : new SafetyRuleEvaluationError('SAFETY_HARD_RULE_EVALUATION_FAILED');
      await this.persistFailure(analysis, failure.code);
      throw failure;
    }
  }

  private async evaluateWithManager(
    manager: EntityManager,
    analysis: FlightAnalysis,
  ): Promise<HardRuleEvaluationSummary> {
    const config = analysis.inputSnapshot.analysisConfig;
    if (
      analysis.safetyRuleSetId === null ||
      analysis.safetyRuleSetHash === null ||
      config.ruleSetId !== analysis.safetyRuleSetId ||
      config.ruleSetHash !== analysis.safetyRuleSetHash ||
      config.ruleVersion !== analysis.ruleVersion
    ) {
      throw new SafetyRuleEvaluationError('SAFETY_RULE_VERSION_MISMATCH');
    }
    const ruleSet = await this.resolver.resolveExact(
      analysis.safetyRuleSetId,
      analysis.ruleVersion,
      analysis.safetyRuleSetHash,
      manager,
    );
    const rules = await manager.getRepository(SafetyRule).find({
      order: { evaluationOrder: 'ASC', id: 'ASC' },
      where: { safetyRuleSetId: ruleSet.id, enabled: true, type: 'HARD_BLOCKER' },
    });
    const findings = await manager.getRepository(RiskFinding).find({
      order: { id: 'ASC' },
      where: { flightAnalysisId: analysis.id },
    });
    const matches: EvaluationResult[] = [];
    for (const rule of rules) {
      const condition = rule.conditionConfig;
      if (
        condition.schemaVersion !== ruleSet.schemaVersion ||
        !isKnownEvaluator(condition.evaluator)
      ) {
        throw new SafetyRuleEvaluationError('SAFETY_RULE_CONFIG_INVALID');
      }
      for (const raw of findings) {
        const normalized = this.normalizer.normalize(raw);
        if (normalized.analysisId !== analysis.id) {
          throw new SafetyRuleEvaluationError('SAFETY_ANALYSIS_INPUT_MISMATCH');
        }
        if (isMatched(condition.evaluator, normalized, raw)) {
          this.evidence.validate(rule, normalized);
          matches.push({ blocker: rule.isBlocker, finding: normalized, rule });
        }
      }
    }
    const evaluation = await this.persistCompleted(
      manager,
      analysis,
      ruleSet,
      rules.length,
      matches,
    );
    return {
      analysisId: analysis.id,
      blockerCount: evaluation.blockerCount,
      hasBlockers: evaluation.hasBlockers,
      matchedRuleCount: evaluation.matchedRuleCount,
      ruleSetHash: ruleSet.configHash,
      ruleSetVersion: ruleSet.version,
    };
  }

  private async persistCompleted(
    manager: EntityManager,
    analysis: FlightAnalysis,
    ruleSet: SafetyRuleSet,
    evaluatedRuleCount: number,
    matches: readonly EvaluationResult[],
  ): Promise<AnalysisSafetyEvaluation> {
    const evaluations = manager.getRepository(AnalysisSafetyEvaluation);
    const existing = await evaluations.findOne({ where: { flightAnalysisId: analysis.id } });
    if (existing !== null) return existing;
    const deduped = [
      ...new Map(matches.map((match) => [`${match.rule.id}:${match.finding.id}`, match])).values(),
    ];
    const blockers = deduped.filter((match) => match.blocker);
    const evaluation = await evaluations.save(
      evaluations.create({
        blockerCount: blockers.length,
        engineVersion: SAFETY_RULE_ENGINE_VERSION,
        failureCode: null,
        flightAnalysisId: analysis.id,
        hasBlockers: blockers.length > 0,
        matchedRuleCount: deduped.length,
        providerCoverage: {
          evaluatedRuleCount: String(evaluatedRuleCount),
          findings: String(deduped.length),
        },
        ruleSetHash: ruleSet.configHash,
        ruleSetVersion: ruleSet.version,
        safetyRuleSetId: ruleSet.id,
        status: 'HARD_RULES_COMPLETED',
        unresolvedCount: 0,
      }),
    );
    await manager.getRepository(AnalysisRuleResult).save(
      deduped.map((match) =>
        manager.getRepository(AnalysisRuleResult).create({
          analysisSafetyEvaluationId: evaluation.id,
          blocker: match.blocker,
          evaluationMetadata: {
            category: match.finding.category,
            measuredValues: match.finding.measuredValues,
            source: match.finding.source,
          },
          locationMetadata: match.finding.location,
          matched: true,
          normalizedFindingRef: match.finding.id,
          reasonCode: match.finding.reasonCode,
          resultKey: sha256CanonicalJson({
            analysisId: analysis.id,
            finding: match.finding.id,
            ruleCode: match.rule.code,
            ruleVersion: ruleSet.version,
          }),
          ruleCode: match.rule.code,
          safetyRuleId: match.rule.id,
          sourceReferences: [match.finding.id, match.finding.source.recordRef].filter(
            (value): value is string => value !== null,
          ),
        }),
      ),
    );
    return evaluation;
  }

  private async persistFailure(analysis: FlightAnalysis, code: string): Promise<void> {
    if (analysis.safetyRuleSetId === null || analysis.safetyRuleSetHash === null) return;
    const safetyRuleSetId = analysis.safetyRuleSetId;
    const safetyRuleSetHash = analysis.safetyRuleSetHash;
    await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(AnalysisSafetyEvaluation);
      if ((await repository.findOne({ where: { flightAnalysisId: analysis.id } })) !== null) return;
      await repository.save(
        repository.create({
          blockerCount: 0,
          engineVersion: SAFETY_RULE_ENGINE_VERSION,
          failureCode: code,
          flightAnalysisId: analysis.id,
          hasBlockers: false,
          matchedRuleCount: 0,
          providerCoverage: {},
          ruleSetHash: safetyRuleSetHash,
          ruleSetVersion: analysis.ruleVersion,
          safetyRuleSetId,
          status: 'FAILED',
          unresolvedCount: 1,
        }),
      );
    });
  }
}
