# Safety Rule Administration

## Lifecycle and versioning

Safety Rule Sets use one lifecycle: `DRAFT`, `PUBLISHED`, and `ARCHIVED`.

- Drafts are editable and never selected by production analysis.
- Published versions are immutable. Changes require a new draft version.
- Archived versions are excluded from new analysis resolution but are never hard deleted.
- Each version stores its source version, effective window, canonical configuration, SHA-256 hash, schema and policy versions, and optimistic revision.

The admin routes are `/admin/safety-rules` and `/admin/safety-rules/:id`. Mutations require the ADMIN role and are recorded in `AuditLog` in the same database transaction.

## Validation and preview

The centralized draft validator normalizes metadata and rule order, validates the allowlisted data-driven evaluators, scoring caps, status thresholds, evidence requirements, blocker precedence, penalties, schema version, and effective window. Rule definitions contain data only; executable code is not accepted.

Preview is read-only. It returns validation issues, a canonical hash, and typed additions, removals, rule-field changes, policy changes, and effective-window changes. Publishing requires the current draft revision and the exact canonical hash returned by preview. The server locks and revalidates the draft before publishing, so a changed draft is rejected with `SAFETY_RULE_PREVIEW_STALE`.

Overlapping published versions must form a deterministic supersession chain with a later `effectiveFrom`. The resolver selects only published versions effective at the flight plan's `scheduledAt`; it fails closed when no version exists or overlap is ambiguous.

## Historical immutability

An analysis resolves a rule set once and persists its ID, version, canonical hash, effective window, and scoring, confidence, and status policy versions in its immutable input snapshot. Worker stages resolve that exact ID/version/hash rather than the latest published version.

- New published rules affect only new analyses whose scheduled time is in the new effective window.
- Retry and weather-refresh attempts reuse the original `analysisConfig`; missing or mismatched provenance fails with a typed snapshot error.
- Historical reports and READY decisions read stored evaluations and are not recalculated when a rule is published or archived.
- Publishing does not automatically reanalyze, revoke, or change READY plans.
- Archiving does not remove old rules, findings, scores, confidence, status, report evidence, or retry provenance.

## Admin workflow

1. Create a blank draft or create a version from a published/archived set.
2. Edit metadata, effective window, ordered rule definitions, category caps, and score/confidence/status thresholds.
3. Save the draft and preview its typed diff.
4. Resolve all blocking validation issues and review the exact canonical hash.
5. Publish the previewed revision. The version becomes immutable and applies only to new analyses.
6. Archive a version to exclude it from new resolution while retaining history.

The MVP does not include executable rule scripts, bulk import/export, multi-stage approval, automatic optimization, audit-log UI, or live simulation against production user plans.
