# M14 Security Baseline

## Scope

This baseline covers M14.1, M14.2, and M14.4 for the MVP. Malware quarantine, database benchmarking, queue redesign, external WAF, OAuth, MFA, and cookie-based refresh architecture remain outside this batch.

## Environment boundary

The browser allowlist is limited to `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_MAP_STYLE_URL`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_ALLOW_INDEXING`, `NEXT_PUBLIC_DEBUG_FLIGHT_PLAN_WIZARD`, and `NEXT_PUBLIC_MAP_DEBUG`. These values contain only public origins, indexing policy, and non-sensitive diagnostic flags. Debug flags remain disabled in production. JWT signing material, MySQL/Redis credentials, object-storage keys, provider credentials, and internal secrets remain server-only. `verify:m14-client-bundle` builds with exact canary secrets and scans production JS, CSS, manifests, RSC/HTML output, and source maps when present.

Authentication uses `Authorization: Bearer` and stores access/refresh credentials in `sessionStorage`. Tokens are not accepted from query parameters, redirects, or unrelated request bodies. This avoids automatic cross-site credential submission, but a successful same-origin XSS can still read session storage. CSP, output encoding, dependency review, and avoiding unsafe HTML remain required; this baseline does not claim complete XSS prevention.

## Cookie and CSRF posture

The application has no authentication cookie and frontend API requests do not use `credentials: include`. CORS credentials are disabled. Consequently, auth mutations are not driven by browser-ambient credentials and a synthetic CSRF token would not add useful protection to the current bearer-token contract. If cookie authentication is introduced later, the change requires `Secure`, appropriate `SameSite`, minimal `Path`/`Domain`, Origin/Referer checks, and a CSRF-token design.

## CORS and proxy trust

`WEB_ORIGIN` is a comma-separated list of absolute HTTP(S) origins. Values are normalized and matched exactly; wildcard, credential-bearing, path-bearing, `null`, and suffix-spoofed origins are rejected. Server-to-server requests without `Origin` remain valid. Allowed methods and request headers are explicit, preflight max age is 600 seconds, and only `X-Correlation-ID` plus `Retry-After` are exposed.

`TRUST_PROXY_HOPS` defaults to `0`. Proxy trust is enabled only with an explicit hop count from 1 to 5, so client-supplied forwarding headers do not become trusted by default.

## Security headers

Next and Nest disable `X-Powered-By` and emit CSP, `nosniff`, Referrer Policy, Permissions Policy, Cross-Origin Opener Policy, and Cross-Origin Resource Policy. CSP denies objects and framing and restricts API/map origins to configured exact origins. MapLibre workers may use `blob:`. The current Next bootstrap and application styles require `'unsafe-inline'` for script/style; `'unsafe-eval'` and wildcard sources are not allowed. Moving to per-request nonces is a deferred architecture change.

HSTS is emitted only when `NODE_ENV=production` and `SECURITY_HSTS_ENABLED=true`. Operators must enable it only behind confirmed HTTPS termination. API HSTS additionally requires a secure request as determined by the controlled proxy policy.

## Logging

All structured application logging passes through a non-mutating recursive sanitizer. It redacts authorization/cookie headers, passwords, hashes, tokens, secrets, API/access keys, private keys, database connection values, credentials, JWT-looking values, URL credentials, arrays, nested values, and `Error.cause`; circular values are safe. Correlation ID, method, path without query, status, error code, and safe identifiers remain available. Auth/upload requests and raw DTOs are not logged.

## Distributed rate limits

The limiter uses Redis Lua `INCR` plus first-hit expiry, disables offline queueing, and fails closed with `503` for sensitive operations when Redis is unavailable. `429` responses contain a safe action-specific code, `retryAfterSeconds`, correlation ID, and `Retry-After`; Redis keys and counters are never exposed.

| Action | Default limit | Window | Key material |
| --- | ---: | ---: | --- |
| Register | 5 | 1 hour | IP + normalized email hash |
| Login | 10 | 15 minutes | IP + normalized email hash |
| Refresh | 30 | 15 minutes | IP + refresh-token hash subject |
| Change password | 5 | 15 minutes | IP + user ID hash |
| Create analysis | 10 | 1 minute | user ID hash + user/resource hash |
| Retry analysis | 5 | 1 hour | user ID hash + user/resource hash |
| Route/weather/SSE auxiliary | 30 | 1 minute | user ID hash + optional user/resource hash |
| Flight Log CSV upload | 10 | 1 hour | user ID hash |
| Restricted Zone preview/import | 10 | 1 hour | admin user ID hash |

Authenticated limits do not depend only on IP or session ID, so opening another session or supplying forwarding headers does not bypass user-level limits. Rate limits complement existing idempotency and state checks; they do not replace them. Upload limits execute before multipart parsing/storage.

## Mutation and ownership policy

Every mutation uses strict Zod object schemas or an explicit multipart allowlist. Unknown top-level and nested properties fail with `400`; client-controlled `ownerId`, `userId`, role, status, archive/publish timestamps, actor/audit data, analysis results, route versions, storage keys, and session hashes are not entity input. The waypoint raw-body boundary is immediately parsed by the strict domain schema; multipart fields are checked against a fixed set before use.

Private data is selected by `id + ownerId` or an owner-qualified relation for UserDrone, Battery, FlightPlan/waypoints/report, Analysis/events/results, FlightLog/prediction data/upload, and dashboard aggregates. A foreign resource returns safe `404`; a USER on an Admin route receives `403`. The MVP exposes no source-file download endpoint. Upload ownership is checked before object storage and queueing.

## Token revocation and replay

Refresh tokens are opaque, stored as SHA-256 hashes, rotated transactionally, and single-use. Concurrent rotation yields one successor and one rejection; replay of the old token is rejected. Logout revokes the current session, password change revokes all user sessions, and lock/archive revoke all sessions in the same audited transaction.

Access JWTs include a session ID. The global guard checks the current refresh session, user status, and database role on every private request. Therefore rotation, logout, password change, lock, and archive invalidate an old access token immediately. After lock/archive the revoked-session check currently resolves first and returns `401 INVALID_ACCESS_TOKEN`; a fresh login is separately blocked by account status. A role claim that differs from the database role is rejected.

## Threat summary and residual risk

Protected assets include credentials, user-owned plans/logs, analysis results, Admin mutations, object storage, and queue capacity. The principal threats in this scope are XSS token theft, secret leakage, IDOR, privilege escalation, token replay, upload/analysis abuse, and forged proxy identity. Controls above reduce those risks and are continuously checked by unit, architecture, and isolated runtime tests.

Residual risks include sessionStorage exposure after successful XSS, CSP `'unsafe-inline'`, bearer-token theft before detection, denial of service against shared infrastructure, and unscanned CSV malware content. CSV quarantine belongs to M14.3 and is not represented as completed here.
