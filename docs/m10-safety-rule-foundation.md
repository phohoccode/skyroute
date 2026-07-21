# M10 Safety Rule Foundation

## Scope

This foundation implements versioned MVP hard rules only. It does not calculate a Safety Score, create `BLOCKED`, `WARNING`, or `READY_CANDIDATE` safety statuses, change a Flight Plan to `READY`, or add a report UI.

## Rule Set Versioning

`safety_rule_sets` stores a stable key, version, publish status, UTC effective interval `[effectiveFrom, effectiveUntil)`, schema version, source, and canonical SHA-256 configuration hash. `safety_rules` stores typed condition and evidence requirements, deterministic order, category, severity, explicit blocker flag, reason code, message, and recommendation.

Published sets are immutable operational records. A changed rule configuration must use a new set version. The seed never overwrites a published version: the same key/version/hash is a no-op, while a different hash is a conflict.

New analyses resolve exactly one published set for their scheduled time. The snapshot and `flight_analyses` record the set ID, version, hash, and resolution time. Existing analyses with `ruleVersion = mvp-unassigned` remain historical records and are neither backfilled nor considered safety-evaluated.

Run the seed after migrations:

```text
pnpm seed:safety-rules
```

The seeded `skyroute-mvp/mvp-v1` set contains five hard blockers:

- `SAFETY_RESTRICTED_ZONE_PROHIBITED_INTERSECTION`
- `SAFETY_WEATHER_WIND_LIMIT_EXCEEDED`
- `SAFETY_WEATHER_GUST_LIMIT_EXCEEDED`
- `SAFETY_BATTERY_CAPACITY_INSUFFICIENT`
- `SAFETY_BATTERY_RETURN_RESERVE_NOT_MET`

## Pipeline And Evidence

The analysis worker runs `HARD_RULE_EVALUATION` after restricted zones, weather, terrain, and battery estimation, before finalization. It reads only outputs persisted for the same immutable analysis. It never reads current Flight Plan state, live provider data, client flags, or another analysis.

Findings are normalized at read/evaluation time. The normalized contract has canonical code/category/severity, independent `isBlocker`, reason code, source lineage, typed location, measured/threshold values with units, freshness, recommendation, and metadata version. Legacy findings remain unchanged; incomplete historical metadata is not invented.

Every MVP blocker requires a stable reason code and evidence. Zone blockers require prohibited-zone identity/version and segment location. Weather blockers require sample source/version, measured wind or gust, and the effective drone limit. Battery capacity and reserve blockers require formula source/version, measured upper scenario value, threshold, and timeline reference. Missing or mismatched evidence produces a typed incomplete-evaluation failure rather than an unsupported blocker.

`analysis_safety_evaluations` stores immutable hard-rule summary data only. `analysis_rule_results` stores deterministic, deduplicated matched results with source references and normalized evidence. Neither table stores a score or safety status.

## Limits

Hard-rule results are planning evidence, not an aviation, legal, or safety certification. Terrain warnings remain non-blocking in this MVP set. M10.3 will add scoring, and M10.6 onward will add safety status and any READY eligibility behavior.
# M10 Safety Scoring Policy

## Versioning

- `mvp-v1` remains the published hard-rule-only rule set and is never modified.
- `mvp-v2` supersedes `mvp-v1`, retains all five hard blockers, and adds nine non-blocking penalty rules.
- `safety-score-mvp-v1`, `safety-confidence-mvp-v1`, and `safety-status-policy-mvp-v1` are independent, persisted policy identities.
- Historical analysis keeps its exact rule-set id, version, and hash. A legacy hard-rule-only analysis is not backfilled with a score.

## Score

The score starts at 100 and only subtracts persisted non-blocking penalties. It is clamped once, after category caps, to 0 through 100. A hard blocker never contributes a score penalty and can therefore coexist with a score of 100.

MVP category caps are restricted zones 35, weather 35, terrain 30, battery 15, and data-quality/system 15. Penalty rules use fixed, linear-ratio, count-capped, or data-quality scaling and maximum or capped aggregation. Each penalty stores a deterministic key, rule/reason code, source and finding references, location when available, raw value, threshold, policy version, and points.

These weights are MVP product policy, not a regulatory standard or a safety guarantee.

## Confidence

Confidence is calculated independently of the safety score and has a separate score, level, reasons, components, and version. It uses rule/evidence completeness, required provider presence/currentness/quality, and battery-estimate confidence. Missing or unresolved hard-rule evidence produces `UNAVAILABLE` with a null confidence score rather than a fabricated zero.

Consequently, a hazardous but well-evidenced route can have low safety score with high confidence, while a score of 100 can still have low confidence because provider data is stale, partial, or unavailable.

## Safety Status

The immutable analysis result resolves one status in this precedence order:

1. `BLOCKED` if any hard blocker matched, independent of score or confidence.
2. `WARNING` when no blocker exists but score/confidence is below the MVP threshold of 80, non-blocking penalties exist, required provider data is missing, or evidence is unresolved.
3. `READY_CANDIDATE` only when there are no blockers or penalties, score and confidence are at least 80, all required provider outputs are present, and all evidence is complete.

`READY_CANDIDATE` is not a Flight Plan `READY` transition. Current-freshness revalidation, action to READY, report UI, and export remain deferred to M10.7-M10.9 and M10.11.
