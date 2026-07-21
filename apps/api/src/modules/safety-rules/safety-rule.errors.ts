export class SafetyRuleEvaluationError extends Error {
  public constructor(
    public readonly code:
      | 'SAFETY_RULE_VERSION_MISMATCH'
      | 'SAFETY_RULE_CONFIG_INVALID'
      | 'SAFETY_RULE_EVALUATOR_NOT_FOUND'
      | 'SAFETY_FINDING_NORMALIZATION_FAILED'
      | 'SAFETY_FINDING_EVIDENCE_INCOMPLETE'
      | 'SAFETY_HARD_RULE_EVALUATION_FAILED'
      | 'SAFETY_HARD_RULE_EVALUATION_INCOMPLETE'
      | 'SAFETY_SCORE_RULES_UNAVAILABLE'
      | 'SAFETY_ANALYSIS_INPUT_MISMATCH',
  ) {
    super(code);
    this.name = 'SafetyRuleEvaluationError';
  }
}
