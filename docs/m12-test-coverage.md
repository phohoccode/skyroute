# M12 Test Coverage

## Coverage matrix

| Acceptance criterion | Test type | Evidence | Runtime verifier | Status | Known limitation |
| --- | --- | --- | --- | --- | --- |
| Admin shell is hidden from USER and protected routes do not flash | Web component | `navigation-and-boundaries.spec.tsx`, `admin-shell.spec.tsx` | Auth guard step in M12 foundation | Covered | Browser visual pass remains manual |
| Anonymous/User/forged role rejected; active ADMIN accepted | API E2E | `admin-authorization.e2e.spec.ts` | `verify:m12-admin-audit-foundation` | Covered | Route classes share the same global guards |
| Every Admin write declares a cataloged action or read-only exemption | Architecture | `admin-audit-controller-coverage.spec.ts`, `admin-audit-architecture.spec.ts` | All M12 module verifiers | Covered | Static guard checks controller declarations; transaction behavior is integration-tested separately |
| Audit actor, action, entity, request context, before/after and changed fields are complete | Unit/integration | `audit-log.service.spec.ts`, module service tests | All M12 verifiers inspect audit rows | Covered | Failed mutations use transactional rollback and do not write a misleading success row |
| Audit failure rolls back sensitive mutation | Unit/MySQL integration | `audit-log.service.spec.ts`, user/model/zone/rule service suites | Module verifiers force representative failures | Covered | Failure audit rows are not part of the current transactional-success policy |
| Audit rows are append-only | MySQL integration | migration and trigger tests | Foundation and complete verifier reject update/delete | Covered | No retention/delete workflow exists |
| Nested secrets and legacy unsafe values are redacted | Unit/runtime | `audit-read-safety.spec.ts`, `audit-read.service.spec.ts` | Complete verifier inserts a legacy unsafe fixture | Covered | Token-shape detection is deliberately conservative |
| Audit list/filter/pagination returns summaries only | API service/UI | `audit-read.service.spec.ts`, `admin-audit-status.spec.tsx` | Complete verifier exercises real MySQL filters | Covered | Concurrent insertion ordering is stabilized by timestamp then ID |
| Audit detail provides deterministic structured diff | Unit/UI | `audit-read-safety.spec.ts`, `admin-audit-status.spec.tsx` | Complete verifier checks status transition diff | Covered | Large safe strings are UI-truncated at 500 characters |
| User lifecycle, session revoke, self/last-admin guard and archive | API/UI/integration | `admin-pages.spec.tsx`, admin management service tests | `verify:m12-admin-users-drone-models` | Covered | None |
| Drone Model draft/version/publish/archive/concurrency/history | API/UI/integration | `drone-models.controller.e2e.spec.ts`, `admin-pages.spec.tsx` | `verify:m12-admin-users-drone-models` | Covered | None |
| Restricted Zone draft/version/publish/import/archive/geometry/history | API/UI/integration | restricted-zone admin suites, `admin-restricted-zones.spec.tsx` | `verify:m12-restricted-zones` | Covered | Browser map visual pass remains manual |
| Safety Rule draft/preview exact hash/version/publish/archive/history | API/UI/integration | safety-rule admin suites, `admin-safety-rules.spec.tsx` | `verify:m12-safety-rules` | Covered | None |
| Historical Drone Model, zone and rule references are not rewritten | MySQL integration | module history tests | users/models, zones, and safety-rules verifiers | Covered | Each domain proves its own persisted reference contract |
| Provider status handles healthy/down/degraded/unknown safely and caches briefly | Unit/UI/runtime | `admin-provider-status.service.spec.ts`, `admin-audit-status.spec.tsx` | Complete verifier probes MySQL, Redis, BullMQ, and MinIO | Covered | External provider failures use stored snapshot freshness rather than active probes |
| Admin UI loading, empty, error/retry, filters, lifecycle and accessibility labels | Web component | `admin-pages.spec.tsx`, `admin-restricted-zones.spec.tsx`, `admin-safety-rules.spec.tsx`, `admin-audit-status.spec.tsx` | Not applicable | Covered | Responsive visual inspection remains manual |

## Version and archive invariants

- Drone Models: only DRAFT is editable; ACTIVE is immutable; duplicate versions conflict; ARCHIVED is hidden from new selection while historical `UserDrone` references remain.
- Restricted Zones: only DRAFT is editable; ACTIVE geometry/version remains immutable; archive excludes new analysis resolution but preserves stored analysis evidence.
- Safety Rules: only DRAFT is editable; publish requires the exact preview hash; archive excludes new resolution; retry and historical report paths retain the original rule ID, version, hash, and policy versions.
- Users: LOCKED and ARCHIVED accounts cannot restore sessions; archive revokes sessions without deleting owned resources.
- Audit Logs: domain archive actions never update, archive, or delete audit rows.

Legacy catalog actions (`USER_STATUS_CHANGED`, `DRONE_MODEL_CREATED`, `RESTRICTED_ZONE_CREATED`, `RESTRICTED_ZONE_UPDATED`, `SAFETY_RULE_VERSION_PUBLISHED`) are retained as documented compatibility identifiers for already-written audit history. New controllers use the specific lifecycle actions verified by the architecture test.

## Runtime verification

`pnpm verify:m12-admin-complete` runs the four isolated M12 module verifiers and the final audit/provider verifier. Each database verifier creates a uniquely named MySQL database, runs migrations, performs assertions, and drops the database in `finally`. The final verifier also uses a unique BullMQ prefix, obliterates its queue, closes Redis connections, probes the configured MinIO bucket without creating objects, and does not touch development data.
