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

Draft saving and publishing deliberately have different eligibility rules. An empty rule list is a
valid structural draft and can be saved for later work. Once a rule is present, its persisted shape
must be valid: codes and evaluation order are unique, required explanations are present, numeric
relationships are valid, and an evaluator has its required condition data. In particular,
`FINDING_CODE` requires at least one finding code. These structural errors block draft saving;
publish-only requirements such as an enabled scoring rule, a current preview, and a matching hash do
not.

The Admin UI loads the finite finding catalog from
`GET /admin/safety-rules/finding-catalog`. The catalog is generated from the same constants used by
analysis producers. The scoring selector only offers entries with `scoringEligible=true`; blocking
findings remain available to hard-rule evaluators instead of scoring rules.

New rules receive a stable generated rule code. Rule code and reason code remain separate persisted
identifiers: the rule code identifies the rule, while the reason code identifies the result reason.
Published values are immutable. Unknown codes already present in an older draft are displayed as
legacy values and preserved until an administrator explicitly removes them. The UI does not offer
arbitrary custom finding codes.

The admin editor runs the same structural checks before sending a mutation. Editable failures are
shown beside the exact field and in a linked summary that identifies the rule and focuses the first
invalid control. The API remains authoritative and returns allowlisted `{ code, path }` field errors
for validator failures; the web client translates codes to user-facing Vietnamese and never renders
raw validator messages or paths. Errors without a safe field mapping remain form-level errors.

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
4. Resolve all publish requirements shown by the UI. The checklist explains missing scoring rules,
   invalid effective windows, unsaved changes, missing or outdated previews, and typed validation
   errors without exposing internal reason codes.
5. Publish the previewed revision. The version becomes immutable and applies only to new analyses.
6. Archive a version to exclude it from new resolution while retaining history.

The Admin detail page derives its publish button and requirement checklist from one presentation
model. A draft must have at least one enabled scoring rule, a valid effective window, no unsaved form
changes, a current preview whose hash matches the saved canonical hash, and a publishable backend
validation result. The preview action validates the saved draft and displays the typed diff. The
server remains authoritative and repeats validation, revision, status, effective-window, and hash
checks inside the publish transaction.

Canonical and preview hashes are available under `Chi tiết kỹ thuật` for audit/troubleshooting.
Administrators are shown `Bản xem trước đã cập nhật` or `Bản xem trước không còn khớp với bản nháp`
and are never expected to compare hash strings manually.

The MVP does not include executable rule scripts, bulk import/export, multi-stage approval, automatic optimization, or live simulation against production user plans.
