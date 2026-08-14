# Backend Clean Code, Architecture, and Performance Audit

Audit date: 2026-08-14  
Scope: `apps/api`, database migrations, backend runtime integrations, and backend verifiers  
Baseline commit: `8616f38`

## Status

**ACCEPTABLE WITH FOLLOW-UP**

The backend is organized around bounded NestJS modules, validates environment and request input, enforces authorization on the server, and has broad automated coverage. The audit found two concrete storage-failure semantics defects and one logging-policy inconsistency. These were fixed with focused regression tests. No rewrite, new abstraction layer, dependency upgrade, schema change, or speculative index was introduced.

Remaining risks are documented rather than hidden: object cleanup can still leave inaccessible orphan objects while storage is unavailable, analysis-outdated event publication is not chunked, Redis clients are distributed across several bounded integrations, and several historical verifier scripts have drifted from current contracts.

## Baseline

| Check | Result |
| --- | --- |
| Worktree | Clean before audit |
| API lint | PASS |
| Root typecheck | PASS |
| API tests | PASS, 132 files / 631 tests |
| API production build | PASS |
| Migration check | PASS, no pending migrations |
| Root lint | FAIL on three pre-existing unused-variable warnings in a Web file outside this audit |
| Infrastructure | MySQL, Redis, MinIO, and ClamAV healthy |

## Backend Inventory

| Module | Source files | Approximate lines | Primary ownership |
| --- | ---: | ---: | --- |
| `admin` | 15 | 3,128 | Administrative commands and views |
| `analyses` | 27 | 4,228 | Analysis lifecycle, snapshots, queue, workers |
| `audit` | 14 | 855 | Immutable administrative audit records |
| `auth` | 16 | 884 | Credentials, access/refresh sessions |
| `battery-estimation` | 9 | 2,368 | Versioned battery calculation |
| `dashboard` | 6 | 711 | Bounded workspace summaries |
| `drone-catalog` | 7 | 201 | Public model catalog |
| `flight-logs` | 34 | 5,000 | Upload, quarantine, processing, metrics |
| `flight-plans` | 25 | 2,540 | Owned plans, routes, lifecycle |
| `flight-plan-templates` | 32 | 5,012 | Template library, media, use, ratings, reviews, moderation |
| `geocoding` | 7 | 411 | Geocoding provider boundary |
| `health` | 11 | 517 | Liveness/readiness dependencies |
| `restricted-zones` | 12 | 1,658 | Geometry and restricted-zone lifecycle |
| `safety-rules` | 16 | 2,501 | Rule drafts, validation, publication |
| `terrain` | 11 | 1,541 | Elevation sampling and evaluation |
| `user-drones` | 18 | 965 | Owned drones and batteries |
| `users` | 5 | 171 | User entity and profile ownership |
| `weather` | 13 | 2,263 | Weather provider, sampling, cache |

The API contains 134 test files and 46 forward-only migration files. Static inventory found 111 entity index declarations and 207 repository/query-builder call sites. Those counts describe source structure, not requests per endpoint.

## Architecture Assessment

The module graph is a pragmatic modular monolith. Feature modules own their entities, services, controllers, and DTOs. Cross-cutting concerns are under `common` and validated configuration under `config`. No NestJS `forwardRef` usage was found, and application startup completed in the security runtime verifier.

Entity imports cross module boundaries where relations require them. This creates compile-time coupling but not a proven runtime dependency cycle. A complete entity extraction would add risk without changing behavior and is deferred.

`AuthorizationModule` imports `AuthModule` to wire global authorization behavior. It is a notable common-to-feature dependency, but no circular resolution or duplicate auth rule was observed, so it remains unchanged.

## Module Ownership

- Authentication and session invalidation belong to `auth`.
- User status and role administration belong to `admin`, with user persistence in `users`.
- Flight-plan ownership and lifecycle belong to `flight-plans`.
- Template lifecycle, use, media, ratings, reviews, and reports belong to `flight-plan-templates`.
- Provider-specific behavior remains behind weather, terrain, geocoding, storage, and malware-scanner services.
- Analysis snapshots are authoritative immutable inputs; current mutable domain entities are not reread as historical truth.
- Queue modules own enqueue/reconcile/worker semantics and use bounded payloads containing identifiers rather than domain aggregates.

No ownership transfer was required by this audit.

## God Service Audit

The largest services are `battery-estimation.service.ts` (about 1,056 lines), `admin-restricted-zones.service.ts` (about 788), `flight-logs.service.ts` (about 677), and `flight-plans.service.ts` (about 644). They are large because they coordinate cohesive domain workflows and already delegate provider, parser, policy, and storage concerns.

No service was split solely by line count. The current boundaries are understandable, and a split would need behavioral characterization tests and a separate approved change. The strongest candidate for later decomposition is battery estimation into explicit input normalization, formula execution, and result mapping, while preserving one versioned formula owner.

## Controller Audit

Controllers primarily validate transport input, obtain the authenticated principal, call one application service, and return typed responses. The template controller is large because it exposes the expanded Phase 2 surface, but business transitions remain in services. No controller contained a duplicated authorization decision that justified a refactor.

## Duplication Audit

Repeated query-builder fragments generally encode different visibility or lifecycle predicates and should not be forced into a generic repository. Domain calculations remain centralized in their corresponding services. No high-confidence duplicate business rule was removed.

The repository intentionally has repeated environment factory calls to one environment parser. This is configuration registration, not duplicate parsing logic.

## DTO / Validation Audit

DTOs use schema validation and explicit enum/range constraints. Update DTOs distinguish omitted values from nullable values. Server-owned fields such as owner, lifecycle state, counters, actor identity, and aggregate values are not accepted through public update DTOs. Geometry, coordinates, percentages, file sizes, and pagination inputs have bounded validation.

No mass-assignment path was found in the audited controllers and services.

## Error Architecture

Domain exceptions carry stable error codes. The global exception filter maps them into the standard API envelope with correlation IDs and sanitizes unexpected failures. Raw database/storage/provider errors are not returned to clients.

Fixed during this audit: a failed storage compensation operation can no longer replace the original database/domain exception during template-media upload. Compensation now covers only failed database persistence, so a signed-response failure after commit cannot delete objects referenced by committed metadata. After a committed media delete, temporary object-storage cleanup failure no longer causes a false API failure response.

## Authorization / IDOR

Backend guards enforce authenticated and admin-only routes. Owned resources are loaded with owner predicates. Public template reads apply public lifecycle visibility rather than trusting frontend navigation. Not-found semantics are used where ownership disclosure would leak resource existence.

Template use constructs a new plan for the caller and does not reuse the author's drone or battery identifiers. Cross-user behavior remains covered by the full API suite and template service tests.

## Database Audit

MySQL 8/InnoDB, `utf8mb4`, explicit migrations, and `synchronize: false` remain authoritative. Primary and foreign key types are consistent with the documented schema. Timestamps use MySQL-compatible precision, soft-delete columns remain nullable, and lifecycle uniqueness is enforced in schema where required.

Entity/migration schema tests and `migration:check` passed. This audit made no schema changes.

## Query Audit

Per-request SQL query counts are **NOT MEASURED** in this audit. Static review confirmed bounded pagination on list endpoints and separate aggregate subqueries in template discovery/detail. No query-count performance claim is made.

Template detail currently performs several independent bounded aggregate queries in parallel. This avoids a Cartesian join but adds round trips. It should only be consolidated after query-count and latency telemetry identifies it as a bottleneck.

## N+1 Findings

No proven N+1 loop was found on the reviewed hot paths. Dashboard and list services batch related records; template metrics use database aggregates; serializers do not issue per-row queries. This is a source-review conclusion, not a production trace.

## Overfetch Findings

List endpoints use bounded projections or bounded entity result sets. No unbounded `relations: true` or material `SELECT *` hot-path defect was found. Some service-level entity loads retrieve complete rows for mutation, which is appropriate because persistence and lifecycle checks use multiple fields.

## Aggregate Correctness

Template usage, save, rating, review, and report metrics use independent correlated subqueries or dedicated aggregate queries. This prevents multiplication caused by joining several one-to-many tables in one aggregate. Existing rating/review concurrency and response tests passed.

## Index Audit

The schema contains 111 explicit entity index declarations. The M14 migration provides the flight-plan hot-path composite index `(owner_id, status, archived_at, scheduled_at, id)` and spatial restricted-zone indexing. Template visibility, ownership, lifecycle, moderation, rating, review, and usage queries have corresponding composite or unique indexes.

No index was added: no unsupported query plan or measured slow query justified one. Duplicate indexes should be reviewed with production cardinality and `performance_schema`, not removed from static inspection alone.

## EXPLAIN Evidence

`pnpm --filter @skyroute/api benchmark:m14-spatial` ran against MySQL 8.4.10 and confirmed `idx_restricted_zones_geometry` for every benchmark case. Representative p50 timings were approximately 0.9-1.3 ms at 100 rows, 2.7-3.0 ms at 1,000 rows, and 17-18 ms at 10,000 rows for intersection/containment cases.

No other endpoint received fresh `EXPLAIN ANALYZE` evidence, so no additional plan claim is made.

## Transaction Audit

State transitions and coupled database mutations use transactions and row locks where conflicting writers matter. External provider calls are generally outside database transactions. Queue reconciliation repairs database/queue failure windows.

Template-media processing and upload happen before the metadata transaction to avoid holding a database lock during Sharp/S3 work. Database persistence failures compensate stored objects; response serialization happens outside that compensation boundary. Delete commits database state before external object deletion, preserving database authority.

## Concurrency / Race Conditions

Unique constraints and pessimistic locks protect duplicate ratings, reports, lifecycle transitions, media ordering, and other check-then-write flows. Queue idempotency is anchored by persisted run state and stable job identity.

Residual risk: storage cleanup during an outage is best effort and currently has no persistent outbox. A warning is emitted, but an orphan object can remain until operational cleanup. This needs a bounded reconciliation design before implementation.

## Queue Audit

Analysis, flight-log processing, and malware scanning are appropriate queue workloads because they are expensive, retryable, and should not extend HTTP request latency. Jobs carry identifiers, use configured attempts/backoff/timeouts/concurrency, retain bounded history, and reconcile orphaned persisted runs.

No queue was added or removed. Existing reconcile queries are bounded. Queue health participates in readiness when the corresponding local worker is disabled or unavailable.

## Analysis Pipeline

Analysis uses immutable snapshots, explicit versions, status transitions, retries, and outdated markers when routes change. Blockers remain separate from numeric safety score. Provider failures are represented as evidence/reason codes instead of being silently treated as safe.

Deferred: publishing one outdated event per historical analysis loads all affected rows for a plan. Large plan histories could increase memory and Redis fan-out. Chunking needs an event-delivery contract and is not a safe incidental refactor.

## Redis Audit

Redis is used for security rate limits, weather cache, analysis pub/sub, BullMQ, and health. Security rate limiting fails closed where bypass would weaken protection; optional weather cache behavior degrades without becoming authoritative.

Five explicit ioredis construction sites plus BullMQ-managed connections were identified. They are bounded by integration ownership, but connection count should be observed under replica/worker scaling before introducing a shared connection factory.

## Cache Audit

Cache keys include domain/version context and do not use cached data as authorization truth. Public template cache entries contain public-safe payloads. Mutations invalidate related owner/public/detail aggregates. No cross-user cache leakage was found in source or tests.

## Storage Audit

Object keys are generated server-side, signed URLs are short-lived, uploads are size/type bounded, and image metadata is processed by Sharp. Flight-log uploads pass through quarantine and malware scanning before processing.

This audit hardened template-media compensation. Cleanup failures now produce redacted structured warnings and preserve authoritative database/API outcomes. Object keys are deliberately omitted from warning metadata. Persistent cleanup reconciliation remains a documented follow-up.

## External Provider Audit

Weather, terrain, geocoding, S3-compatible storage, and malware scanning are behind dedicated services. Timeout, retry, backoff, total budget, concurrency, stale-data, and coverage policies are centralized in validated configuration. Provider failures do not become false safety assurances.

## Config Audit

Runtime configuration is parsed through the centralized environment schema and registered Nest config factories. Direct `process.env` access is limited to config factories and the TypeORM CLI data source boundary. Secrets are required/validated according to environment, and no secret was introduced by this audit.

## Logging / Privacy

The structured logger recursively redacts credential-like keys, bearer values, JWT-shaped values, URL credentials, and error text. Correlation IDs are included in request/exception logging and API error envelopes.

The direct startup `console.log` was replaced with `StructuredLoggerService`. Template-media cleanup warnings contain only operation, template ID, optional media ID, and error type; they exclude storage keys and file contents.

## Dead Code

### Removed

No dead backend code was removed. Static suspicion alone was not sufficient evidence.

### Deferred

- Historical verifier assumptions that no longer match current contracts should be updated in a verifier-maintenance change.
- `AuthorizationModule` dependency direction should be reconsidered only if a real cycle or reuse requirement emerges.
- Large cohesive services need characterization evidence before decomposition.

## Dependency Cleanup

The audit upgraded only the direct backend image processor from `sharp@0.34.5` to `sharp@0.35.0`. The previous version was in the affected range for high-severity inherited libvips advisories and processes untrusted template images. Version 0.35.0 is the first patched release, supports the repository's Node `>=20.9.0` contract, and passed image processing plus MinIO runtime verification.

The initial full dependency audit reported 28 findings (16 high). After the backend upgrade, `pnpm audit --prod` still reports 15 findings (8 high), but every remaining production path is under `apps__web` through Next.js/PostCSS/Nanoid or Next's Sharp dependency. The non-production audit also reports build-tool paths such as Nest CLI/AJV. Those require a separately bounded frontend/toolchain upgrade and were not changed by a backend audit.

Current AWS SDK output warns that future support for Node.js 20 changes after January 2027; this is a planned runtime-upgrade concern, not a current compatibility failure.

## Performance Before/After

**NOT MEASURED.** The implemented fixes change failure semantics and logging, not normal-path query or CPU performance. Claiming a latency improvement would be unsupported. Spatial baseline measurements are recorded under EXPLAIN Evidence.

## Hot Path Assessment

- Template discovery: bounded pagination and database aggregates; monitor correlated-subquery cost at higher cardinality.
- Template detail: bounded but aggregate round-trip count is a likely first optimization target after telemetry.
- Flight-plan list/dashboard: covered by composite indexes and bounded results.
- Analysis: CPU/provider/queue latency dominates database lookup time.
- Restricted-zone intersection: spatial index verified through 10,000-row fixtures.
- Upload flows: Sharp, scanner, and object storage dominate; concurrency and file sizes are bounded.

## Cross-user Template Use Regression

Template use remains caller-owned and reconstructs route/configuration snapshots without copying the template author's drone or battery ownership. API tests covering template service and cross-user behavior remained green in the full suite.

## Security Regression

The M14 security baseline verifier passed with real application module startup. Auth/ownership rules, standardized error envelopes, redacted logging, upload quarantine, request limits, rate limiting, and CORS/config behavior remain intact. No password, token, authorization value, object key, or raw provider response was added to logs.

## Reliability

MySQL, Redis, MinIO, and ClamAV containers were healthy during the audit. Migration state was current. Queue reconciliation and readiness checks detected unavailable dependencies rather than masking them. Storage cleanup now preserves database authority and original errors during dependency failure.

Known reliability gaps are persistent orphan-object reconciliation and stale verifier scripts. These are visible follow-ups, not silently accepted behavior.

## Files Changed

- `apps/api/src/main.ts`: route startup output through structured logging.
- `apps/api/src/modules/flight-plan-templates/flight-plan-template-media.service.ts`: best-effort, redacted object cleanup after rollback/commit.
- `apps/api/test/flight-plan-template-media.service.spec.ts`: storage-failure regression tests.
- `apps/api/scripts/verify-m21-template-media.ts`: provide the new logger dependency in the runtime harness.
- `apps/api/package.json`: upgrade the vulnerable direct Sharp runtime dependency to 0.35.0.
- `pnpm-lock.yaml`: lock Sharp 0.35.0 and matching platform artifacts.
- `docs/backend-clean-code-architecture-performance-audit.md`: this evidence report.

## Migrations

No migration was created or modified. `migration:check` reported no pending migrations.

## Tests

| Test/check | Result |
| --- | --- |
| Focused template-media compensation tests | PASS, 3 tests |
| API full suite baseline | PASS, 132 files / 631 tests |
| API full suite after changes | PASS, 133 files / 634 tests |
| M21 media verifier after Sharp upgrade | PASS, 9 files / 57 tests plus MySQL/MinIO runtime verifier |
| M23 rating verifier | PASS, 7 files / 52 tests plus MySQL runtime verifier |
| M24 review verifier | PASS, 8 files / 56 tests plus MySQL runtime verifier |
| M25 moderation verifier | PASS, 4 files / 13 tests plus MySQL runtime verifier |
| M14 security baseline | PASS |
| M14 spatial benchmark | PASS |

## Runtime QA

- Docker infrastructure status: MySQL 8.4.10, Redis 7.4.9, MinIO, and ClamAV healthy.
- Production `dist/main.js` smoke test: `/health/live` returned `UP`; `/health/ready` returned HTTP 200 with MySQL, Redis, migrations, analysis queue, object storage, and ClamAV all `UP`. The audit process was stopped afterward.
- MySQL spatial benchmark: PASS with spatial index selected.
- Template rating/review/moderation MySQL runtime verifiers: PASS.
- M14 security application-startup verifier: PASS.
- Browser QA: not applicable to this backend-only audit.
- Manual destructive failure injection against shared development data was not performed.

Two verifier failures were classified as baseline harness drift:

- `verify:m14-performance` expects an obsolete frontend source pattern around MapLibre.
- `verify:m14-operations` starts with local workers disabled/deterministic malware scanning but expects readiness 200, conflicting with current health tests and fail-closed readiness behavior.
- `verify:m22-confirmed-usage` expects the pre-review metrics shape and rejects the current `reviewCount` field.

## Validation

| Command | Result |
| --- | --- |
| `pnpm format` | PASS |
| `pnpm format:check` | PASS |
| `pnpm --filter @skyroute/api lint` | PASS |
| `pnpm lint` | FAIL on three pre-existing unused-variable warnings in `flight-plan-template-save-button.tsx`; no backend finding |
| `pnpm typecheck` | PASS for API and Web |
| `pnpm --filter @skyroute/api test` | PASS, 133 files / 634 tests |
| `pnpm --filter @skyroute/api verify:m21-template-media` | PASS, including MySQL/MinIO runtime verification |
| `pnpm --filter @skyroute/api build` | PASS |
| `SKYROUTE_NEXT_DIST_DIR=.next-backend-audit pnpm build` | PASS for API and Web; 23 static/dynamic Web routes generated |
| `pnpm migration:check` | PASS, no pending migrations |
| `pnpm audit --prod --audit-level high` | FAIL on Web-only production dependency paths; no remaining `apps__api` production path in output |

The first root build attempt compiled the API and then failed before Web compilation with `ENOTEMPTY` on `.next/types`, which was held by the existing development server on port 3000. The complete root production build then passed using the repository-supported `SKYROUTE_NEXT_DIST_DIR` override; the temporary output was removed and generated `next-env.d.ts` churn was reverted explicitly.

## Deferred High-risk Refactors

1. Add durable object-cleanup reconciliation/outbox only with an explicit retention and retry contract.
2. Chunk analysis-outdated event publication after defining ordering/idempotency guarantees.
3. Measure template detail/discovery SQL count and latency before query consolidation or counter denormalization.
4. Consolidate Redis connection ownership only after measuring connection pressure across API and worker replicas.
5. Split large services only with characterization tests and a separately reviewed ownership plan.
6. Repair historical verifier expectations without weakening current readiness or response contracts.

## Git

HEAD remains `8616f38`. The worktree contains five modified tracked paths and two untracked additions from this audit; nothing is staged. `git diff --check` passes. No reset, revert, clean, commit, push, or tag was performed.

## Final Backend Review

1. **Is module ownership appropriate?** Yes. Feature modules own domain behavior; common code is limited to cross-cutting infrastructure.
2. **Are any God Services still concerning?** Battery estimation and several admin/flight-log services are large, but cohesive. They warrant future characterization, not an immediate split.
3. **Is there a circular dependency worth fixing?** No runtime Nest cycle or `forwardRef` was found. Entity-level reciprocal imports remain a monitored compile-time coupling.
4. **Does important duplicated business logic remain?** None was proven. Similar predicates serve distinct visibility/lifecycle contracts.
5. **Does a hot path have a known N+1?** No proven N+1 was found in source/tests; production tracing is still needed for certainty.
6. **Does an endpoint materially overfetch?** No material unbounded overfetch was found. Mutation loads intentionally use complete entities.
7. **Can aggregate counts be corrupted by join multiplication?** Current template aggregates avoid that pattern with independent subqueries/queries.
8. **Are indexes sufficient for hot paths?** Current documented hot paths are covered; spatial use is measured. Higher-cardinality production plans remain unmeasured.
9. **Does a transaction hold locks too long?** No external provider/Sharp work was found inside the reviewed template-media transaction. Other critical transitions are narrow and bounded.
10. **Does a significant race remain?** Database writes are protected by locks/constraints. Storage cleanup remains eventually unresolved during a prolonged outage.
11. **Is any queued job unnecessary?** No. Analysis, scanning, and log processing are valid asynchronous workloads.
12. **Can a job become stuck or retry incorrectly?** Attempts/timeouts/backoff and reconciliation exist; operational monitoring must still alert on backlog/stalled runs.
13. **Can Redis/cache leak across users?** No cross-user key/payload leak was found. Database authorization remains authoritative.
14. **Can upload/storage failure create an orphan object?** Yes, if cleanup itself fails. The request now preserves the correct database/API result and emits a safe warning; durable reconciliation is deferred.
15. **Is sensitive data logged or exposed?** No known path after replacing the startup console output; structured redaction and generic 500 mapping are active.
16. **Is Template Use detached from the author's drone/battery?** Yes. It uses the route/config snapshot and caller-owned selections.
17. **What premature optimization should remain untouched?** Aggregate subquery structure, dedicated queue boundaries, and existing composite indexes should remain until measurements justify change.
18. **Likely first bottleneck at 10x traffic?** External-provider/analysis throughput and template aggregate query load, followed by Redis/worker connection pressure.
19. **Largest production blocker today?** At repository release level, unresolved high-severity Web dependency advisories. Within the backend, the largest gap is durable reconciliation for failed object cleanup.
20. **Is the backend production-ready?** **YES, WITH MINOR ISSUES.** Required backend follow-ups are durable orphan cleanup, verifier maintenance, production query telemetry, and a planned Node runtime/AWS SDK compatibility upgrade. The repository as a whole should not be released until the separately scoped Web dependency advisories are resolved.
