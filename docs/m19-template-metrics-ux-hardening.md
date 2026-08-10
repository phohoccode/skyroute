# M19 Flight Plan Template Metrics & UX Hardening

## Metric contract

- `saveCount` is the number of current rows in `saved_flight_plan_templates` for a template. The unique user/template relation makes repeated Save idempotent; Unsave removes that relation.
- `useCount` is the number of persisted `flight_plans` rows whose `source_template_id` points to the template. Opening or cancelling the wizard, editing a plan, running analysis and publishing a template version do not increment it. Archived Flight Plans remain counted while their provenance row remains.
- Both values are template-level aggregates. A new current version, unpublish or archive does not reset them. Existing Flight Plans remain pinned to `sourceTemplateVersionId` and never live-sync to a newer version.
- `template-library-metrics.ts` is the single backend source for counts and current-user flags. There is no materialized counter, tracking table, migration, environment variable or new dependency in M19.

## API and query behavior

Discovery, Mine, Saved and Detail use the same response mapper and expose `saveCount`, `useCount`, `savedByCurrentUser` and `usedByCurrentUser`. Used keeps its historical fields `timesUsedByCurrentUser` and `lastUsedVersionNumber` while its available template summary uses the same canonical mapper.

List queries use aggregate subqueries in the paginated query and never request metrics per card. Discovery/Mine/Saved execute a count query plus one bounded page query. Used executes two aggregate queries and bounded batched lookups for templates, latest plans and source versions. Detail uses bounded repository queries. All list orderings have a deterministic ID tie-breaker.

## Cache matrix

| Mutation | Discovery | Mine | Saved | Used | Detail | Versions |
|---|---:|---:|---:|---:|---:|---:|
| Create template | - | invalidate | - | - | - | - |
| Save/Unsave | invalidate | - | invalidate | - | invalidate | - |
| Persist plan from template | invalidate | invalidate | invalidate | invalidate | invalidate | - |
| Metadata update | invalidate | invalidate | invalidate | invalidate | invalidate | - |
| Publish/Unpublish/Archive | invalidate | invalidate | invalidate | invalidate | invalidate | - |
| Create/Discard pending version | - | - | - | - | - | invalidate |
| Publish version | invalidate | invalidate | invalidate | invalidate | invalidate | invalidate |

Detail and version keys have separate namespaces. No Template mutation invalidates the root Template key. Logout/account replacement removes all protected Template queries, including current-user flags, while explicitly public application metadata remains cached.

## UX behavior

- Card and Detail share one metric component and Vietnamese labels for both counts.
- Initial list/detail loads use skeletons. Same-tab pagination/filter refetch keeps shape-compatible previous data and exposes a polite background-update status. Cross-tab response shapes are never reused.
- Discovery, Mine, Saved and Used have distinct unfiltered empty copy. Filter-empty offers a clear action. Errors render separately from empty state and keep a retry action without exposing backend messages.
- Tab changes remove unrelated URL parameters and reset pagination. A stale page greater than the server's last page resolves to the last valid page.
- A pending version disables creation with an adjacent programmatic explanation. Save/Unsave, lifecycle and form mutations retain their existing duplicate-submit locks and error state.
- The discovery map still consumes the current list result and was not moved or remounted by the hardening. It does not make a per-card Template API request.

## Runtime evidence

`pnpm verify:m19-template-hardening` creates an isolated migrated MySQL database and uses one creator plus two consumers. It verified:

1. Owner cannot Save their own template.
2. Two consumers Save; a duplicate Save remains idempotent and all accounts observe `saveCount = 2` with account-correct flags.
3. Two persisted V1 plans produce `useCount = 2`; publishing V2 does not reset either metric.
4. A new V2 plan produces `useCount = 3`; existing plans remain pinned to V1.
5. Archiving a generated Flight Plan leaves `useCount = 3`.
6. Unpublish leaves `saveCount = 2` and `useCount = 3`, hides Saved availability and preserves each consumer's Used history.
7. Both Unsave operations remove all saved rows. The temporary database and verifier Redis keys are removed in `finally`; a follow-up information-schema query returned `temporary_database_count=0`.

The wizard regression suite verifies that navigation or cancellation does not submit, while only the explicit final create action persists a plan and runs Template-use invalidation.

## Validation evidence

Recorded on 2026-08-10 from `main` at baseline `4bcf8fa`:

- `pnpm format`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`: pass.
- Focused M19 verifier: 35 API tests, isolated three-account runtime and 51 Web tests pass.
- Full suites: 124 API files / 584 tests and 88 Web files / 618 tests pass.
- `pnpm build`: API and all 22 Next routes build successfully.
- `pnpm migration:check`: no pending migration. `pnpm migration:show`: all migrations through `AddFlightPlanTemplatePersonalLibrary1784556000000` applied. M19 has no schema change.
- Visual consistency: static audits and 12 files / 139 tests pass. Internal-code, form-validation and upload-control verifiers pass.
- Known baseline-only verifier failures remain outside Template code: Vietnamese copy (`occurrences` in two Admin files), motion (four existing RAF exceptions and wizard motion marker), dialogs (`file-dropzone` allowlist), status badges (two Admin files and `route-map`), and the M14 accessibility verifier's final key-form label assertion after its build and 63 tests pass. Per task policy these unrelated baselines were recorded, not modified.
- The Browser connector reported `No browser is available`. Manual visual QA and automated browser QA were therefore not claimed. Existing component tests cover tabs, dialogs, focus, alerts and responsive class contracts; real viewport/200% visual evidence remains an environment limitation.

Phase 3 social/community features remain deferred.
