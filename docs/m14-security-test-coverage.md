# M14 Security Test Coverage

## Coverage matrix

| Resource or boundary | Authentication / authorization | Ownership / IDOR | Mass assignment | Rate limit | Runtime verifier |
| --- | --- | --- | --- | --- | --- |
| Auth register/login | Explicit public routes; safe errors | N/A | Strict register/login DTOs | IP + normalized email hash | CORS, normal login, repeated login 429 |
| Refresh session | Opaque body token only; rotation | User/session binding | Strict refresh DTO | IP + token-derived hash | rotation, old-token replay, concurrent reuse |
| Logout/password/status | Global bearer guard; Admin role for status | Principal/session binding | Strict action DTO; no actor/status override | change-password policy | logout, password revoke-all, lock/archive revoke-all |
| User profile | Global bearer guard | Current principal only | rejects role/status/owner fields | N/A | privilege payload rejected |
| UserDrone | Global bearer guard | `id + ownerId`; foreign 404 | strict create/update | N/A | foreign read/update/archive, no mutation |
| Battery | Global bearer guard | owned parent and nested battery | strict create/update | N/A | foreign create/read/update/archive, no mutation |
| FlightPlan/waypoints | Global bearer guard | owner-qualified plan and relations | strict create/update/waypoints | route calculation auxiliary | foreign read/update/archive/clone/waypoints/route |
| Analysis/results/events | Global bearer guard | analysis through owned plan | strict request; server-owned result | create/retry/auxiliary | foreign detail/retry/report; create 404 then 429 |
| FlightLog/predictions | Global bearer guard; private quarantine | log and plan owner predicates | strict JSON/multipart allowlists; scan fields server-owned | CSV upload user limit before storage | foreign access 404; quarantine, scan, promotion, infected/failure parse gating |
| Restricted Zone import | ADMIN role + audit metadata | Admin resource | strict GeoJSON/action DTOs | preview and commit | decorator/config/unit coverage |
| Safety Rule / Drone Model Admin | ADMIN role + audited writes | Admin resource | strict nested DTOs | N/A | USER 403; actor/role override rejected |
| Dashboard/settings | Global bearer guard | current principal aggregate/session | strict profile/password DTOs | password policy | architecture and auth regression suites |
| CORS / headers | exact origin; no credentials | N/A | N/A | preflight policy | allowed/spoofed origin, API and Next headers |
| Logs / client bundle | server-only env boundary | N/A | N/A | N/A | canary bundle/HTML/log scan |

## Automated suites

- `m14-mass-assignment.spec.ts` injects representative server-owned fields across auth, drones, batteries, plans/waypoints, analysis, flight logs, Admin users/models/zones, and nested Safety Rules.
- `m14-security-architecture.spec.ts` checks global authentication, explicit public routes, raw-body parsing boundaries, ownership-aware service families, logging constraints, and required rate-limit decorators.
- `access-token-auth.guard.spec.ts`, `refresh-session.service.spec.ts`, `auth.service.spec.ts`, `token.service.spec.ts`, and `admin-authorization.e2e.spec.ts` cover malformed/expired/forged credentials, session status, concurrent refresh, revoked sessions, and forged roles.
- `security-rate-limit.guard.spec.ts` and `auth-rate-limit.guard.spec.ts` cover key strategy, 429 contracts, retry timing, user/resource scope, and Redis fail-closed behavior.
- `structured-logger.spec.ts`, `cors.config.spec.ts`, `security-headers.middleware.spec.ts`, and web `security-headers.spec.ts` cover redaction and browser boundary configuration.
- Existing UserDrone, Battery, FlightPlan, Analysis, FlightLog, Admin audit, and dashboard suites remain regression coverage for domain-specific ownership and permissions.
- `flight-log-content-sniffer.spec.ts`, `flight-log-malware-scanner.spec.ts`, `flight-log-scan-contract.spec.ts`, Flight Log upload/storage suites, and web Flight Log page tests cover executable/archive/binary rejection, deterministic scanner verdicts, sanitized stable results, queue payload boundaries, `202`, status badges, terminal messaging, and no raw preview.

## Runtime verifier

`pnpm verify:m14-security-baseline` performs a production web build with canaries, scans exposed output, creates a fresh MySQL database, runs all migrations, uses fresh Redis rate/queue namespaces, starts Nest and Next production servers, and creates USER A, USER B, and ADMIN fixtures.

The runtime flow verifies exact CORS and preflight behavior, security headers, IDOR across drone/battery/plan/analysis/report/log/upload, no mutation or audit side effects, USER-to-ADMIN escalation rejection, token query rejection, forged/expired credentials, refresh rotation and concurrency, logout/password/status revocation, auth/analysis/upload 429 contracts, sanitized logs, public HTML canary absence, and production error-page headers. It always drops the temporary database and deletes isolated Redis keys in `finally`. Foreign CSV ownership fails before storage, so the verifier intentionally creates no MinIO object; storage ordering is additionally covered by the Flight Log upload service tests.

`pnpm verify:m14-upload-quarantine` runs two fresh isolated scenarios with real MySQL, Redis/BullMQ and MinIO. It observes quarantine before scanning and no parse job, promotes and hash-verifies CLEAN input, completes existing M11 normalization, retains INFECTED input only in rejected storage, exhausts timeout retries fail-closed, verifies USER B receives 404, rejects client scan/object-key fields before storage, checks USER/SYSTEM provenance contains summaries only, and removes database, Redis and object-storage residue in `finally`.
