import { Injectable } from '@nestjs/common';

import { SafetyRuleEvaluationError } from './safety-rule.errors';
import type { NormalizedFinding } from './finding-normalizer.service';

@Injectable()
export class FindingEvidenceValidator {
  public validate(
    rule: Readonly<{ evidenceRequired: readonly string[] }>,
    finding: NormalizedFinding,
  ): void {
    if (
      finding.analysisId.length === 0 ||
      finding.reasonCode === null ||
      finding.source.version === null
    ) {
      throw new SafetyRuleEvaluationError('SAFETY_FINDING_EVIDENCE_INCOMPLETE');
    }
    for (const requirement of rule.evidenceRequired) {
      if (requirement === 'location' && finding.location.type === 'NONE') {
        throw new SafetyRuleEvaluationError('SAFETY_FINDING_EVIDENCE_INCOMPLETE');
      }
      if (
        (requirement === 'measuredValue' || requirement === 'thresholdValue') &&
        finding.measuredValues.length === 0
      ) {
        throw new SafetyRuleEvaluationError('SAFETY_FINDING_EVIDENCE_INCOMPLETE');
      }
      if (requirement === 'timeline' && finding.location.type !== 'TIMELINE_EVENT') {
        throw new SafetyRuleEvaluationError('SAFETY_FINDING_EVIDENCE_INCOMPLETE');
      }
    }
  }
}
