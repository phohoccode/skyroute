import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AnalysisBatteryEstimate } from '@api/modules/battery-estimation/entities/analysis-battery-estimate.entity';
import { AnalysisBatteryTimelinePoint } from '@api/modules/battery-estimation/entities/analysis-battery-timeline-point.entity';
import { RiskFinding } from '@api/modules/analyses/entities/risk-finding.entity';

import { AnalysisRuleResult } from './entities/analysis-rule-result.entity';
import { AnalysisSafetyPenalty } from './entities/analysis-safety-penalty.entity';
import { AnalysisSafetyEvaluation } from './entities/analysis-safety-evaluation.entity';
import { SafetyRule } from './entities/safety-rule.entity';
import { SafetyRuleSet } from './entities/safety-rule-set.entity';
import { FindingEvidenceValidator } from './finding-evidence-validator.service';
import { FindingNormalizer } from './finding-normalizer.service';
import { SafetyHardRuleEvaluator } from './safety-hard-rule-evaluator.service';
import { SafetyScoringService } from './safety-scoring.service';
import { SafetyRuleResolver } from './safety-rule-resolver.service';
import { SafetyRuleDraftValidator } from './safety-rule-draft-validator.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AnalysisBatteryEstimate,
      AnalysisBatteryTimelinePoint,
      AnalysisRuleResult,
      AnalysisSafetyPenalty,
      AnalysisSafetyEvaluation,
      RiskFinding,
      SafetyRule,
      SafetyRuleSet,
    ]),
  ],
  providers: [
    FindingEvidenceValidator,
    FindingNormalizer,
    SafetyHardRuleEvaluator,
    SafetyScoringService,
    SafetyRuleResolver,
    SafetyRuleDraftValidator,
  ],
  exports: [
    SafetyHardRuleEvaluator,
    SafetyScoringService,
    SafetyRuleResolver,
    SafetyRuleDraftValidator,
  ],
})
export class SafetyRulesModule {}
