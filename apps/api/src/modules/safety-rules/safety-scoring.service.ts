import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { sha256CanonicalJson } from '@api/modules/analyses/canonical-json';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import {
  AnalysisProviderType,
  ProviderFreshnessStatus,
} from '@api/modules/analyses/entities/analysis.enums';
import { FlightAnalysis } from '@api/modules/analyses/entities/flight-analysis.entity';
import { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';
import { AnalysisBatteryEstimate } from '@api/modules/battery-estimation/entities/analysis-battery-estimate.entity';

import { AnalysisSafetyPenalty } from './entities/analysis-safety-penalty.entity';
import { AnalysisSafetyEvaluation } from './entities/analysis-safety-evaluation.entity';
import { SafetyRule } from './entities/safety-rule.entity';
import { FindingEvidenceValidator } from './finding-evidence-validator.service';
import { FindingNormalizer, type NormalizedFinding } from './finding-normalizer.service';
import { SafetyRuleEvaluationError } from './safety-rule.errors';
import { SafetyRuleResolver } from './safety-rule-resolver.service';
import {
  calculateSafetyConfidence,
  calculateSafetyScore,
  resolveSafetyStatus,
  SAFETY_CONFIDENCE_VERSION,
  SAFETY_SCORE_CONFIG_HASH,
  SAFETY_SCORE_CONFIG_VERSION,
  SAFETY_SCORE_FORMULA_VERSION,
  SAFETY_STATUS_POLICY_VERSION,
  type ScoringPenalty,
} from './safety-scoring.policy';
import type { SafetyPenaltyCondition } from './safety-rule.types';

type PenaltyCandidate = Readonly<{
  finding: NormalizedFinding | null;
  rawValue: number | null;
  rule: SafetyRule;
  sourceReferences: readonly string[];
  thresholdValue: number | null;
}>;

type CalculatedPenalty = PenaltyCandidate &
  Readonly<{
    penaltyKey: string;
    points: number;
  }>;

export type SafetyScoringSummary = Readonly<{
  analysisId: string;
  confidenceLevel: string | null;
  confidenceScore: number | null;
  safetyScore: number | null;
  safetyStatus: string | null;
}>;

function numberValue(value: string | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function unique(values: readonly string[]): readonly string[] {
  return [...new Set(values)].toSorted();
}

function asPenaltyCondition(rule: SafetyRule): SafetyPenaltyCondition | null {
  const condition = rule.conditionConfig;
  return condition.evaluator === 'FINDING_CODE' || condition.evaluator === 'BATTERY_CONFIDENCE'
    ? condition
    : null;
}

function penaltyPoints(condition: SafetyPenaltyCondition, rawValue: number | null): number {
  const { basePenalty, maximumPenalty, scaling } = condition;
  let points = basePenalty;
  if (scaling.mode === 'LINEAR_RATIO' && rawValue !== null) {
    const normalized = Math.max(
      0,
      Math.min(
        1,
        condition.evaluator === 'BATTERY_CONFIDENCE'
          ? (scaling.upperBound - rawValue) / (scaling.upperBound - scaling.lowerBound)
          : (rawValue - scaling.lowerBound) / (scaling.upperBound - scaling.lowerBound),
      ),
    );
    points = basePenalty + (maximumPenalty - basePenalty) * normalized;
  }
  if (scaling.mode === 'TIERED' && rawValue !== null) {
    points =
      scaling.tiers
        .filter((tier) => rawValue >= tier.minimum)
        .toSorted((left, right) => right.minimum - left.minimum)[0]?.points ?? 0;
  }
  return Math.max(0, Math.min(maximumPenalty, Number(points.toFixed(3))));
}

function aggregate(
  candidates: readonly CalculatedPenalty[],
  condition: SafetyPenaltyCondition,
): readonly CalculatedPenalty[] {
  const ordered = candidates.toSorted((left, right) => {
    const points = right.points - left.points;
    return points === 0 ? left.penaltyKey.localeCompare(right.penaltyKey) : points;
  });
  if (condition.aggregation === 'MAXIMUM') return ordered.slice(0, 1);
  const limit =
    condition.scaling.mode === 'COUNT_CAPPED' ? condition.scaling.maximumOccurrences : Infinity;
  const selected: CalculatedPenalty[] = [];
  let total = 0;
  for (const candidate of ordered.slice(0, limit)) {
    const remaining = Math.max(0, condition.maximumPenalty - total);
    if (remaining === 0) break;
    const points = Math.min(candidate.points, remaining);
    selected.push({ ...candidate, points });
    total += points;
  }
  return selected;
}

@Injectable()
export class SafetyScoringService {
  public constructor(
    private readonly dataSource: DataSource,
    private readonly resolver: SafetyRuleResolver,
    private readonly normalizer: FindingNormalizer,
    private readonly evidence: FindingEvidenceValidator,
  ) {}

  public async evaluate(analysis: FlightAnalysis): Promise<SafetyScoringSummary> {
    return this.dataSource.transaction((manager) => this.evaluateWithManager(manager, analysis));
  }

  private async evaluateWithManager(
    manager: EntityManager,
    analysis: FlightAnalysis,
  ): Promise<SafetyScoringSummary> {
    const evaluations = manager.getRepository(AnalysisSafetyEvaluation);
    const evaluation = await evaluations.findOne({ where: { flightAnalysisId: analysis.id } });
    if (evaluation === null || evaluation.status !== 'HARD_RULES_COMPLETED') {
      if (evaluation?.status === 'COMPLETED') return this.summary(analysis.id, evaluation);
      throw new SafetyRuleEvaluationError('SAFETY_HARD_RULE_EVALUATION_INCOMPLETE');
    }
    if (analysis.safetyRuleSetId === null || analysis.safetyRuleSetHash === null) {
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
      where: { enabled: true, safetyRuleSetId: ruleSet.id, type: 'SCORE_PENALTY' },
    });
    if (rules.length === 0) throw new SafetyRuleEvaluationError('SAFETY_SCORE_RULES_UNAVAILABLE');
    const [findings, providers, battery] = await Promise.all([
      manager.getRepository(RiskFinding).find({
        order: { id: 'ASC' },
        where: { flightAnalysisId: analysis.id },
      }),
      manager.getRepository(AnalysisProviderSnapshot).find({
        where: { flightAnalysisId: analysis.id },
      }),
      manager.getRepository(AnalysisBatteryEstimate).findOne({
        where: { flightAnalysisId: analysis.id },
      }),
    ]);
    const unresolved: string[] = [];
    const candidates = this.collectCandidates(analysis, rules, findings, battery, unresolved);
    const penalties = this.aggregateCandidates(analysis.id, candidates);
    const scoringPenalties: ScoringPenalty[] = penalties.map((penalty) => ({
      category: penalty.rule.category,
      evaluationOrder: penalty.rule.evaluationOrder,
      penaltyKey: penalty.penaltyKey,
      points: penalty.points,
      ruleCode: penalty.rule.code,
    }));
    const score = calculateSafetyScore(scoringPenalties);
    const confidence = calculateSafetyConfidence({
      batteryConfidence: battery?.confidenceScore ?? null,
      hasCompleteRuleEvidence: unresolved.length === 0 && evaluation.unresolvedCount === 0,
      providerStates: this.providerStates(providers),
      unresolvedCount: unresolved.length + evaluation.unresolvedCount,
    });
    const requiredProvidersPresent = this.providerStates(providers).every(
      (provider) => provider.present,
    );
    const status = resolveSafetyStatus({
      confidence,
      hasBlockers: evaluation.hasBlockers,
      penalties: scoringPenalties,
      requiredProvidersPresent,
      score,
      unresolvedCount: unresolved.length + evaluation.unresolvedCount,
    });
    const now = new Date();
    const penaltyRepository = manager.getRepository(AnalysisSafetyPenalty);
    await penaltyRepository.save(
      penalties.map((penalty) =>
        penaltyRepository.create({
          analysisSafetyEvaluationId: evaluation.id,
          category: penalty.rule.category,
          contextMetadata: {
            aggregation: asPenaltyCondition(penalty.rule)?.aggregation,
            maximumPenalty: asPenaltyCondition(penalty.rule)?.maximumPenalty,
            scaling: asPenaltyCondition(penalty.rule)?.scaling,
          },
          evaluationOrder: penalty.rule.evaluationOrder,
          findingReferences: penalty.finding === null ? [] : [penalty.finding.id],
          locationMetadata: penalty.finding?.location ?? null,
          penaltyKey: penalty.penaltyKey,
          penaltyPoints: penalty.points.toFixed(3),
          rawValue: penalty.rawValue?.toFixed(6) ?? null,
          reasonCode: penalty.rule.reasonCode,
          ruleCode: penalty.rule.code,
          ruleSetVersion: ruleSet.version,
          safetyRuleId: penalty.rule.id,
          scoreFormulaVersion: SAFETY_SCORE_FORMULA_VERSION,
          sourceReferences: penalty.sourceReferences,
          thresholdValue: penalty.thresholdValue?.toFixed(6) ?? null,
        }),
      ),
    );
    evaluation.baseScore = score.baseScore;
    evaluation.confidenceComponents = confidence.components;
    evaluation.confidenceLevel = confidence.level;
    evaluation.confidenceReasons = confidence.reasons;
    evaluation.confidenceScore = confidence.score;
    evaluation.confidenceVersion = SAFETY_CONFIDENCE_VERSION;
    evaluation.failureCode = null;
    evaluation.providerCoverage = {
      ...evaluation.providerCoverage,
      requiredProvidersPresent: String(requiredProvidersPresent),
      scoringRules: String(rules.length),
      unresolvedPenaltyCandidates: String(unresolved.length),
    };
    evaluation.safetyScore = score.finalScore;
    evaluation.safetyStatus = status.status;
    evaluation.scoreBreakdown = {
      assumptions: ['Score is an MVP product policy, not a safety guarantee.'],
      cappedCategories: score.cappedCategories,
      categoryTotals: score.categoryTotals,
      penaltyCount: score.penaltyCount,
      unresolvedPenaltyCandidates: unique(unresolved),
    };
    evaluation.scoreConfigHash = SAFETY_SCORE_CONFIG_HASH;
    evaluation.scoreConfigVersion = SAFETY_SCORE_CONFIG_VERSION;
    evaluation.scoreFormulaVersion = SAFETY_SCORE_FORMULA_VERSION;
    evaluation.scoringCalculatedAt = now;
    evaluation.status = 'COMPLETED';
    evaluation.statusPolicyVersion = SAFETY_STATUS_POLICY_VERSION;
    evaluation.statusReasons = status.reasons;
    evaluation.statusResolvedAt = now;
    evaluation.totalPenalty = score.totalPenalty.toFixed(3);
    evaluation.unresolvedCount += unresolved.length;
    await evaluations.save(evaluation);
    return this.summary(analysis.id, evaluation);
  }

  private collectCandidates(
    analysis: FlightAnalysis,
    rules: readonly SafetyRule[],
    findings: readonly RiskFinding[],
    battery: AnalysisBatteryEstimate | null,
    unresolved: string[],
  ): readonly PenaltyCandidate[] {
    const candidates: PenaltyCandidate[] = [];
    for (const rule of rules) {
      const condition = asPenaltyCondition(rule);
      if (condition === null) throw new SafetyRuleEvaluationError('SAFETY_RULE_CONFIG_INVALID');
      if (condition.evaluator === 'FINDING_CODE') {
        for (const raw of findings) {
          if (raw.isBlocker || !condition.findingCodes?.includes(raw.code)) continue;
          const finding = this.normalizer.normalize(raw);
          try {
            this.evidence.validate(rule, finding);
            const first = finding.measuredValues[0];
            candidates.push({
              finding,
              rawValue: first === undefined ? null : first.value / first.threshold,
              rule,
              sourceReferences: unique([finding.id, finding.source.recordRef ?? '']),
              thresholdValue: first?.threshold ?? null,
            });
          } catch {
            unresolved.push(`${rule.code}:${finding.id}`);
          }
        }
      }
      if (
        condition.evaluator === 'BATTERY_CONFIDENCE' &&
        battery !== null &&
        (battery.confidenceScore === null || battery.confidenceScore < 80)
      ) {
        if (battery.confidenceVersion.length === 0) {
          unresolved.push(`${rule.code}:battery-estimate`);
          continue;
        }
        candidates.push({
          finding: null,
          rawValue: battery.confidenceScore,
          rule,
          sourceReferences: [`battery-estimate:${analysis.id}`],
          thresholdValue: 80,
        });
      }
    }
    return candidates;
  }

  private aggregateCandidates(
    analysisId: string,
    candidates: readonly PenaltyCandidate[],
  ): readonly CalculatedPenalty[] {
    const grouped = new Map<string, PenaltyCandidate[]>();
    for (const candidate of candidates) {
      const group = grouped.get(candidate.rule.id) ?? [];
      group.push(candidate);
      grouped.set(candidate.rule.id, group);
    }
    const penalties: CalculatedPenalty[] = [];
    for (const group of grouped.values()) {
      const [first] = group;
      if (first === undefined) continue;
      const condition = asPenaltyCondition(first.rule);
      if (condition === null) continue;
      const deduped = [
        ...new Map(
          group.map((candidate) => {
            const source = candidate.sourceReferences.join('|');
            const penaltyKey = sha256CanonicalJson({
              analysisId,
              ruleCode: candidate.rule.code,
              source,
            });
            return [
              penaltyKey,
              { ...candidate, penaltyKey, points: penaltyPoints(condition, candidate.rawValue) },
            ];
          }),
        ).values(),
      ];
      penalties.push(...aggregate(deduped, condition));
    }
    return penalties.toSorted((left, right) => {
      const order = left.rule.evaluationOrder - right.rule.evaluationOrder;
      return order === 0 ? left.penaltyKey.localeCompare(right.penaltyKey) : order;
    });
  }

  private providerStates(providers: readonly AnalysisProviderSnapshot[]): readonly Readonly<{
    confidence: number | null;
    current: boolean;
    present: boolean;
    provider: string;
    qualityWarning: boolean;
  }>[] {
    const required: readonly [AnalysisProviderType, string][] = [
      [AnalysisProviderType.RESTRICTED_ZONES, 'RESTRICTED_ZONES'],
      [AnalysisProviderType.WEATHER, 'WEATHER'],
      [AnalysisProviderType.TERRAIN, 'TERRAIN'],
    ];
    return required.map(([type, provider]) => {
      const snapshot = providers.find((candidate) => candidate.providerType === type) ?? null;
      const quality = snapshot?.qualityMetadata ?? null;
      return {
        confidence: numberValue(
          typeof quality?.confidence === 'number' ? String(quality.confidence) : null,
        ),
        current: snapshot?.freshnessStatus === ProviderFreshnessStatus.FRESH,
        present: snapshot !== null,
        provider,
        qualityWarning:
          snapshot === null ||
          snapshot.freshnessStatus !== ProviderFreshnessStatus.FRESH ||
          quality?.confidenceLevel === 'LOW' ||
          quality?.confidenceLevel === 'UNAVAILABLE',
      };
    });
  }

  private summary(analysisId: string, evaluation: AnalysisSafetyEvaluation): SafetyScoringSummary {
    return {
      analysisId,
      confidenceLevel: evaluation.confidenceLevel,
      confidenceScore: evaluation.confidenceScore,
      safetyScore: evaluation.safetyScore,
      safetyStatus: evaluation.safetyStatus,
    };
  }
}
