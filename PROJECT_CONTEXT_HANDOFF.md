# Project Context Handoff

## 1. Executive Summary

SkyRoute is a Vietnamese-language drone flight-planning application. Its MVP helps individual
operators and administrators configure drones and batteries, design waypoint routes, analyze
restricted airspace, weather, terrain, and battery consumption, produce a traceable safety report,
and compare predicted flight metrics with manually entered or CSV-imported flight logs.

The product deliberately does not control aircraft and does not claim that a score guarantees
safety. A blocking safety rule is a first-class result and cannot be replaced by a low numeric
score. Reports retain route, provider, formula, and rule provenance so historical decisions remain
explainable.

The repository is a pnpm monorepo with two applications and no internal package workspace:
`apps/web` is a Next.js App Router frontend and `apps/api` is a NestJS REST API. The browser calls
the API directly through a typed feature-local client. The API owns authentication, role and
ownership enforcement, validation, transactions, background processing, and persistence.

The backend uses MySQL 8/InnoDB through TypeORM and `mysql2`. Spatial route and restricted-zone data
uses SRID 4326 geometry types and MySQL spatial functions. Redis backs distributed rate limits,
BullMQ queues, cache, event propagation, and operational queue state. Flight-log source files use
S3-compatible object storage; the local stack uses MinIO.

Analysis runs asynchronously through BullMQ. The API snapshots mutable plan inputs, evaluates route
geometry, restricted zones, weather, terrain, battery, hard rules, and scoring, then publishes
progress through Server-Sent Events (SSE). Provider data and findings carry confidence, freshness,
reason codes, and version metadata.

The frontend uses React 19, Tailwind CSS 4, a small shadcn/Radix-style primitive layer, React Hook
Form with Zod, TanStack Query, MapLibre GL, and Terra Draw. Workspace and Admin routes share a
viewport shell with one scrolling main region. Map-heavy components are loaded on client-only
boundaries.

Authentication uses short-lived bearer access tokens and rotating refresh tokens. The current web
implementation stores both in `sessionStorage`; the API stores only refresh-token hashes. Global
backend guards enforce authentication and RBAC, while services and policies enforce ownership.
Client route boundaries and menu visibility are supplementary UX controls, not the security
boundary.

Milestones M0 through M14 are checked complete in `docs/tasks.md`. M15 (MVP acceptance, release
validation, documentation, and release) is entirely unchecked. The worktree was clean before this
handoff file was created, so no in-progress implementation can be reconstructed from a diff. The
latest commit adds standardized status badges and the restricted-zone geometry editor.

No test, build, migration, or runtime verifier was executed during this survey. Commands and prior
coverage claims below were established from manifests, CI, source, tests, and documentation. A new
agent must not treat their existence as evidence that HEAD currently passes all gates.

## 2. Repository Snapshot

| Item                    | Value                                                                          |
| ----------------------- | ------------------------------------------------------------------------------ |
| Repository root         | `E:\Project\Drone-Flight-Planner`                                              |
| Branch                  | `main`, tracking `origin/main`                                                 |
| HEAD                    | `f7003444f1c59db7db8775f93e2052a69b53a8d0`                                     |
| HEAD subject            | `feat(web): standardize status badges and add restricted zone geometry editor` |
| Remote                  | `origin` points to `phohoccode/drone-flight-planner` on GitHub                 |
| Package manager         | pnpm `10.14.0`                                                                 |
| Workspace type          | pnpm monorepo, `apps/*`                                                        |
| Submodules              | None found                                                                     |
| Worktree before handoff | Clean; no staged, modified, deleted, renamed, or untracked files               |
| Worktree after handoff  | Only this new `PROJECT_CONTEXT_HANDOFF.md` is expected                         |
| Survey timestamp        | `2026-07-30 21:32:34 +07:00`                                                   |

The last ten commits, newest first, cover restricted-zone geometry/status badges, upload controls,
dialogs, restricted-zone detail, route progress, motion/reduced-motion, Vietnamese UI copy,
`WEB_ORIGIN` parsing, environment standardization, and planner accessibility/responsiveness.

## 3. Project Structure

```text
Drone-Flight-Planner/
├── .github/workflows/ci.yml       # Quality and MySQL migration CI jobs
├── apps/
│   ├── api/
│   │   ├── scripts/               # Seeds, runtime verifiers, migration checks, benchmark
│   │   ├── src/
│   │   │   ├── common/            # Auth, HTTP envelope, logging, rate limits, operations
│   │   │   ├── config/            # Validated, namespaced Nest configuration
│   │   │   ├── database/          # DataSource, TypeORM options, 33 migrations
│   │   │   ├── modules/           # 16 backend domain modules
│   │   │   ├── app.module.ts
│   │   │   ├── bootstrap.ts
│   │   │   └── main.ts
│   │   ├── test/                  # 100 Vitest unit/integration/e2e-style files
│   │   └── package.json
│   └── web/
│       ├── scripts/               # UI/static verifier scripts
│       ├── src/
│       │   ├── app/               # Next.js App Router routes and route-group layouts
│       │   ├── components/        # Shared shell, UI primitives, status, providers
│       │   ├── features/          # Feature-local API, types, validation, components
│       │   └── lib/
│       ├── test/                  # 54 Vitest/jsdom component and utility files
│       └── package.json
├── docs/
│   ├── adr/                       # Database/ORM architecture decision
│   ├── constitution.md            # Mandatory product/engineering principles
│   ├── spec.md                    # Product and MVP source of truth
│   ├── plan.md                    # Architecture and implementation plan
│   ├── tasks.md                   # Milestone/task status
│   └── ...                        # Domain coverage, runbooks, UI audit/system documents
├── docker-compose.yml             # MySQL, Redis, MinIO and bucket initialization
├── eslint.config.mjs
├── package.json                   # Root orchestration and verifier entry points
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
├── prettier.config.mjs
├── README.md
└── tsconfig.base.json
```

Generated/dependency directories such as `node_modules`, `.next`, `dist`, and `coverage` are
excluded from this map and are ignored by Git. There is no `packages/` shared-library workspace,
Turbo, Nx, Prisma, Drizzle, Playwright, or code-generation workspace in the surveyed repository.

## 4. Technology Stack

| Layer                | Technology                          | Version/Source                                 | Purpose                                            |
| -------------------- | ----------------------------------- | ---------------------------------------------- | -------------------------------------------------- |
| Runtime              | Node.js                             | `>=20.9`; CI `20.19.4`                         | Web/API and scripts                                |
| Workspace            | pnpm                                | `10.14.0`                                      | Dependency and workspace orchestration             |
| Language             | TypeScript                          | `^5.9.3`                                       | Strictly typed source, tests, and scripts          |
| Frontend             | Next.js App Router                  | `^16.2.10`                                     | Routing, build, client/server boundaries           |
| UI runtime           | React / React DOM                   | `^19.2.7`                                      | Client UI                                          |
| Styling              | Tailwind CSS                        | `4.3.3`                                        | Tokens, responsive styles, state styles            |
| UI primitives        | Radix Dialog/Alert Dialog/Separator | `1.1.x`                                        | Accessible dialogs and separators                  |
| Icons                | Lucide React                        | `^1.25.0`                                      | Shared icon set                                    |
| Forms                | React Hook Form                     | `7.82.0`                                       | Form state and submission                          |
| Validation           | Zod                                 | `4.4.3`                                        | Frontend schemas and backend DTO/config validation |
| Form bridge          | `@hookform/resolvers`               | `5.4.0`                                        | Zod resolver                                       |
| Server state         | TanStack Query                      | `5.101.2`                                      | Query cache, mutations, retries                    |
| Maps                 | MapLibre GL                         | `^5.24.0`                                      | Route/restricted-zone rendering                    |
| Geometry editor      | Terra Draw + MapLibre adapter       | `1.32.2` / `1.4.1`                             | Restricted-zone polygon editing                    |
| Backend              | NestJS                              | `^11.1.28`                                     | REST API, DI, guards, modules                      |
| Configuration        | `@nestjs/config`                    | `4.0.4`                                        | Validated namespaced configuration                 |
| ORM                  | TypeORM                             | `1.1.0`                                        | Entity mapping, transactions, migrations           |
| Database driver      | `mysql2`                            | `3.23.0`                                       | MySQL connection                                   |
| Database             | MySQL                               | local/CI image `8.4.10`                        | InnoDB relational and spatial persistence          |
| Queue                | BullMQ                              | `^5.80.9`                                      | Analysis, scan, processing, DLQ jobs               |
| Redis client         | ioredis                             | `^5.11.1`                                      | Queue, cache, rate limits, event state             |
| Object storage       | AWS SDK S3 client                   | `3.990.0`                                      | S3-compatible flight-log storage                   |
| Local object storage | MinIO                               | Compose release pinned in `docker-compose.yml` | Development S3-compatible service                  |
| Password hashing     | bcryptjs                            | `^3.0.3`                                       | Configurable password hashing                      |
| Tokens               | jsonwebtoken                        | `^9.0.3`                                       | Access-token signing/verification                  |
| CSV                  | `csv-parse`                         | `5.6.0`                                        | Flight-log CSV processing                          |
| Testing              | Vitest                              | `^4.1.10`                                      | API and web tests                                  |
| Component testing    | Testing Library + jsdom             | versions in web manifest                       | Web behavior/accessibility tests                   |
| Lint/format          | ESLint 9 / Prettier 3               | root manifest                                  | Repository quality gates                           |

The current source is NestJS 11, despite older conversational references to NestJS 10.

## 5. Applications and Packages

### `apps/web`

- **Responsibility:** public landing/auth pages, protected workspace, planning/reporting UI, flight
  logs, and Admin UI.
- **Entry point:** `src/app/layout.tsx`; route groups use `src/app/(app)/layout.tsx` and
  `src/app/(admin)/layout.tsx`.
- **Providers:** `QueryProvider` wraps `AuthProvider` at the root.
- **Main dependency:** calls `apps/api` over HTTP/SSE through feature-local typed clients.
- **Build output:** `.next` (with verifier-specific alternate output supported by
  `SKYROUTE_NEXT_DIST_DIR` in `next.config.ts`).

### `apps/api`

- **Responsibility:** REST/SSE contracts, authentication, authorization, domain workflows,
  persistence, jobs, providers, audit, health, and operations visibility.
- **Entry points:** `src/main.ts` creates `AppModule`; `src/bootstrap.ts` applies logger, CORS,
  proxy, and Express hardening.
- **Main dependencies:** MySQL, Redis/BullMQ, S3-compatible object storage, weather/elevation
  providers, and optionally ClamAV.
- **Persistence:** TypeORM entities and forward migrations under `src/database`.

### Workspace relationship

There are no shared source packages and no direct package dependency between the two applications.
Contracts are mirrored as frontend TypeScript types in feature API files, not generated from
OpenAPI. Root scripts invoke each app with pnpm filters.

## 6. Architecture

The browser renders public pages or protected route-group layouts. Client components obtain the
session-bound `request`/`stream` functions from `AuthProvider`; TanStack Query owns remote-data
caching. Requests go to the Nest API configured by `NEXT_PUBLIC_API_BASE_URL`.

Nest `AppModule` loads and validates environment values, registers observability and authorization
globally, then composes feature modules. Controllers validate inputs with Zod pipes and delegate to
services. Services use TypeORM repositories/entity managers, ownership policies, explicit
transactions, Redis-backed support services, and provider registries.

Analysis, flight-log malware scans, and flight-log processing enqueue BullMQ jobs. Workers reload
authoritative state and persist lifecycle results transactionally. Analysis progress is published
through Redis-backed event infrastructure and exposed to the web as SSE at
`GET /analyses/:id/events`.

```mermaid
flowchart LR
    Operator[Browser operator] --> Web[Next.js web]
    Admin[Browser admin] --> Web
    Web -->|REST + bearer token| API[NestJS API]
    Web -->|SSE analysis progress| API
    API --> Auth[Global auth/RBAC + ownership]
    API --> Domain[Domain services]
    Domain --> DB[(MySQL 8 / InnoDB)]
    Domain --> Redis[(Redis)]
    Domain --> Queue[BullMQ queues/workers]
    Queue --> DB
    Queue --> Object[(S3-compatible storage)]
    Queue --> Scanner[ClamAV or deterministic test scanner]
    Domain --> Weather[Open-Meteo weather]
    Domain --> Elevation[Open-Meteo elevation]
    Web --> Tiles[Map style/tile service]
```

Runtime boundaries:

- Next server components are minimal route wrappers; feature pages are predominantly client
  components because auth/query/map state is client-side.
- MapLibre and Terra Draw are browser-only and dynamically imported with `ssr: false`.
- The API is stateless for identity aside from MySQL sessions; operations metrics/error groups are
  process memory and reset on restart.
- Redis is required for sensitive distributed rate limits and queues; rate limiting fails closed
  when Redis is unavailable.

## 7. Domain Model

### Identity and authentication

- **Purpose:** registration, login, refresh rotation, logout, profile, password change, account
  status.
- **Entities:** `User`, `RefreshTokenSession`.
- **Rules:** unique normalized email; bcrypt hash never selected by default; only active users can
  authenticate; refresh tokens rotate and old sessions are revoked; password change revokes
  sessions.
- **Permissions:** auth guard is global except explicit `@Public()` routes.
- **Important files:** `modules/auth/auth.service.ts`, `services/refresh-session.service.ts`,
  `common/auth/access-token-auth.guard.ts`, web `features/auth/providers/auth-provider.tsx`.

### Drone catalog, user drones, and batteries

- **Purpose:** versioned Admin catalog plus user-owned drone and battery inventory.
- **Entities:** `DroneModel`, `UserDrone`, `Battery`.
- **Rules:** a user drone selects an active catalog model or carries user-declared custom specs;
  battery health is bounded; referenced records are archived rather than hard-deleted.
- **Permissions:** public authenticated catalog read; ownership predicates for user inventory;
  Admin-only catalog lifecycle.
- **Important files:** `modules/drone-catalog`, `modules/user-drones`, web `features/drones`.

### Flight plans and route geometry

- **Purpose:** create, edit, clone, archive, and prepare a route for analysis.
- **Entities:** `FlightPlan`, `Waypoint`.
- **Rules:** state machine; one HOME plus at least one waypoint; unique order; coordinate/altitude/
  speed/hover validation; drone speed cap; optimistic `routeVersion`; changed inputs make prior
  analyses outdated; READY requires latest valid analysis with no blocker.
- **Spatial data:** waypoint `POINT SRID 4326`, plan route `LINESTRING SRID 4326`.
- **Important files:** `modules/flight-plans`, web `features/flight-plans/components/flight-plan-wizard.tsx`,
  `route-editor.tsx`, and `route-map.tsx`.

### Analysis orchestration

- **Purpose:** create immutable analysis snapshots and coordinate asynchronous evaluation.
- **Entities:** `FlightAnalysis`, `AnalysisSegment`, provider snapshots, weather/terrain samples,
  `RiskFinding`.
- **Rules:** idempotent submission/retry, explicit QUEUED/RUNNING/COMPLETED/FAILED lifecycle,
  retry metadata, progress stages, immutable route/input/rule versions, outdated detection.
- **Runtime:** BullMQ worker plus SSE progress.
- **Important files:** `modules/analyses/analysis-submission.service.ts`,
  `analysis-snapshot.service.ts`, `analysis-worker.service.ts`, `analysis.controller.ts`.

### Restricted zones and geospatial analysis

- **Purpose:** analyze route intersection/proximity and administer versioned zone geometry.
- **Entity:** `RestrictedZone` with `MULTIPOLYGON SRID 4326`.
- **Rules:** draft/active/archive lifecycle; preview before import/publish; geometry validation and
  complexity bounds; exact/near findings; prohibited intersection can block; published historical
  versions remain traceable.
- **Important files:** `modules/restricted-zones`, `modules/admin/admin-restricted-zones*`, web
  `features/admin/components/geometry-editor`.

### Weather

- **Purpose:** sample route/time weather and convert provider data into normalized findings.
- **Entities:** `AnalysisWeatherSnapshot` plus provider snapshot records.
- **Rules:** bounded points/concurrency, cache, stale fallback, timeout/retry budget, coverage and
  confidence; wind/gust rules can block; precipitation/visibility can warn.
- **Provider:** Open-Meteo through a provider registry.
- **Important files:** `modules/weather/open-meteo-weather.provider.ts`,
  `weather-analysis.service.ts`, `weather-evaluation.service.ts`.

### Terrain

- **Purpose:** sample route elevation and evaluate clearance/elevation-change findings.
- **Entity:** `AnalysisTerrainSample` plus provider snapshot metadata.
- **Rules:** bounded interval/count, coverage and resolution thresholds, provider attribution,
  missing-data confidence semantics.
- **Provider:** Open-Meteo elevation through a registry.
- **Important files:** `modules/terrain/open-meteo-elevation.provider.ts`,
  `terrain-analysis.service.ts`, `terrain-evaluation.service.ts`.

### Battery prediction

- **Purpose:** estimate mission consumption and remaining battery at route events.
- **Entities:** `AnalysisBatteryEstimate`, `AnalysisBatteryTimelinePoint`.
- **Rules:** versioned formula/config hashes, expected/lower/upper scenarios, health-adjusted usable
  capacity, reserve policy, return-home/capacity blockers, explicit confidence and assumptions.
- **Important files:** `modules/battery-estimation/battery-estimation.service.ts`,
  `battery-analysis-persistence.service.ts`.

### Safety rules, scoring, and reports

- **Purpose:** evaluate hard blockers and non-blocking penalties, then expose a traceable report.
- **Entities:** `SafetyRuleSet`, `SafetyRule`, `AnalysisRuleResult`,
  `AnalysisSafetyEvaluation`, `AnalysisSafetyPenalty`.
- **Rules:** draft/preview/publish/version/archive lifecycle; published rules immutable; blockers
  remain separate from 0-100 score; findings require reason/evidence; READY provenance is recorded.
- **Important files:** `modules/safety-rules/safety-hard-rule-evaluator.service.ts`,
  `safety-scoring.service.ts`, `flight-plans/report`.

### Flight logs and prediction metrics

- **Purpose:** record actual results manually or through versioned CSV, then compare with a selected
  prediction snapshot.
- **Entities:** `FlightLog`, `FlightLogSourceFile`, `FlightLogSample`,
  `FlightLogProcessingRun`, `PredictionMetric`, `FlightLogSecurityEvent`.
- **Rules:** ownership; quality lifecycle; immutable source provenance; uploads enter quarantine,
  pass content sniffing and malware scan, then parse asynchronously; infected/failed files do not
  enter trusted processing.
- **Important files:** `modules/flight-logs`, especially `flight-log-csv-upload.service.ts`,
  `security/flight-log-scan.worker.ts`, and `flight-log-processing.worker.ts`.

### Administration, audit, dashboard, and operations

- **Purpose:** Admin user status, catalog/zone/rule lifecycle, audit read views, provider/queue
  visibility, and per-user workspace summary.
- **Entity:** append-only `AuditLog`; other actions operate on domain entities.
- **Rules:** ADMIN backend role required; self-lock/archive and last-active-admin protection;
  optimistic conflict checks; sensitive mutation and audit write are coupled; dashboard is
  owner-scoped and bounded.
- **Important files:** `modules/admin`, `modules/audit`, `modules/dashboard`, web
  `features/admin` and `features/dashboard`.

## 8. Database

- **Engine:** MySQL 8.4-compatible, InnoDB, `utf8mb4_0900_ai_ci`, UTC connection timezone.
- **ORM/driver:** TypeORM with `mysql2`.
- **Identifiers:** domain primary keys are `BIGINT UNSIGNED` represented as strings at API/UI
  boundaries.
- **Schema control:** `synchronize: false`, `dropSchema: false`, `migrationsRun: false`; migrations
  are the sole schema-change mechanism.
- **Migration table:** `typeorm_migrations`; each migration runs transactionally.
- **Paths:** runtime and CLI share `createDatabaseOptions`; TS development and built JS globs are
  both supported.
- **Inventory:** 28 `@Entity` classes and 33 forward migrations.
- **Special types:** MySQL `POINT`, `LINESTRING`, and `MULTIPOLYGON` with SRID 4326; JSON columns for
  custom specs, snapshots, evidence, findings, metadata, and normalized validation data.
- **Constraints:** unique email; plan/waypoint order; version uniqueness for catalog/zones/rules;
  job/idempotency keys; prediction metric code per log; check constraints for bounded domain values.
- **Indexes:** ownership/status/time list paths, foreign keys, schedule, queue lifecycle, audit
  filters, and spatial indexes for route/zone access patterns.
- **Foreign keys:** generally `RESTRICT`, preserving historical report and audit references.
- **Transactions:** used for route replacement, session rotation/revocation, analysis snapshots and
  lifecycle, provider output persistence, safety evaluation, log upload/scan/processing, and Admin
  audit-coupled mutations.
- **Seeds:** drone models, restricted zones, and safety rules have explicit scripts.

```mermaid
erDiagram
    USERS ||--o{ REFRESH_TOKEN_SESSIONS : owns
    USERS ||--o{ USER_DRONES : owns
    DRONE_MODELS ||--o{ USER_DRONES : configures
    USER_DRONES ||--o{ BATTERIES : has
    USERS ||--o{ FLIGHT_PLANS : owns
    USER_DRONES ||--o{ FLIGHT_PLANS : flies
    BATTERIES ||--o{ FLIGHT_PLANS : powers
    FLIGHT_PLANS ||--o{ WAYPOINTS : contains
    FLIGHT_PLANS ||--o{ FLIGHT_ANALYSES : analyzed_as
    FLIGHT_ANALYSES ||--o{ ANALYSIS_SEGMENTS : contains
    FLIGHT_ANALYSES ||--o{ RISK_FINDINGS : produces
    FLIGHT_ANALYSES ||--o| ANALYSIS_BATTERY_ESTIMATES : estimates
    SAFETY_RULE_SETS ||--o{ SAFETY_RULES : contains
    FLIGHT_ANALYSES ||--o| ANALYSIS_SAFETY_EVALUATIONS : evaluates
    USERS ||--o{ FLIGHT_LOGS : owns
    FLIGHT_PLANS ||--o{ FLIGHT_LOGS : records
    FLIGHT_LOGS ||--o{ PREDICTION_METRICS : compares
    FLIGHT_LOGS ||--o| FLIGHT_LOG_SOURCE_FILES : sourced_from
    USERS ||--o{ AUDIT_LOGS : acts
```

The ERD is intentionally reduced; provider snapshots, weather/terrain samples, battery timeline,
safety penalties/results, log samples/runs/security events, and restricted-zone references are not
all drawn.

## 9. API

### Style and common contract

- REST JSON plus SSE; no GraphQL/RPC.
- Global access-token and role guards; only explicit `@Public()` routes bypass auth.
- Zod DTOs are passed through `ZodValidationPipe`; strict schemas reject unknown/mass-assignment
  fields on sensitive mutations.
- Error envelope:
  `{ success: false, error: { code, message, details, correlationId, retryAfterSeconds? }, timestamp, path }`.
- Unexpected 5xx responses are normalized and do not return stack traces or raw backend errors.
- List endpoints use `{ items, page, pageSize, total }`; feature DTOs define allowed filters and
  server-side bounds.
- Big integer IDs are serialized as strings and timestamps as JSON dates/ISO strings.
- Frontend API types are manually maintained; no generated client or OpenAPI artifact was found.

### Principal route groups

| Group                  | Important endpoints                                                               | Auth/authorization                                | Input and service boundary                             |
| ---------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------ |
| Health                 | `GET /health`, `/health/live`, `/health/ready`                                    | Public                                            | Health indicators for API/dependencies/migrations      |
| Auth                   | register, login, refresh, logout, change-password, `GET/PATCH /auth/me`           | Register/login/refresh public; rest authenticated | Zod auth DTOs to `AuthService`; per-action rate limits |
| Catalog                | `GET /drone-models`                                                               | Authenticated                                     | Active catalog read                                    |
| Drones/batteries       | CRUD/archive `/drones`, `/batteries`, nested battery create                       | Authenticated + owner-scoped                      | Zod DTOs to user-drone/battery services                |
| Plans                  | CRUD/archive/clone, waypoints, route calculation, report, READY                   | Authenticated + owner-scoped                      | Versioned DTOs; transactional route/state services     |
| Analyses               | create/retry/read plus zone/weather/terrain/battery output and SSE                | Authenticated + owner-scoped                      | Submission/read services; security rate limits         |
| Flight logs            | manual create, upload, list/detail/update/confirm/invalid                         | Authenticated + owner-scoped                      | Strict JSON/multipart boundaries; upload rate limit    |
| CSV contract           | `GET /flight-logs/csv-template`, `/csv-schema`                                    | Public                                            | Versioned bounded template/schema                      |
| Dashboard              | `GET /dashboard`                                                                  | Authenticated + principal ownership               | Bounded aggregate service                              |
| Admin users/models     | list/detail and lifecycle actions                                                 | ADMIN                                             | Conflict DTOs; sensitive-action audit guard            |
| Admin zones            | list/detail/create/update, import preview/commit, preview/publish/archive/version | ADMIN                                             | Strict geometry/import DTOs; import rate limit         |
| Admin safety rules     | list/detail/create/update, preview/publish/archive/version                        | ADMIN                                             | Draft/preview hash/revision contracts                  |
| Admin audit/operations | audit list/options/detail; provider status; operations                            | ADMIN                                             | Read-only filtered operational contracts               |

`AnalysisController` exposes `GET /analyses/:id/events` as SSE. The web hook
`features/flight-plans/hooks/use-analysis-progress.ts` reconnects through the authenticated stream
client and falls back to query reads as implemented there.

## 10. Frontend

### Routes and layouts

- Public: `/`, `/login`, `/register`, root 404/error/global error.
- Workspace route group: `/dashboard`, `/drones`, `/flight-plans`, `/flight-plans/new`,
  `/flight-plans/:id`, `/flight-plans/:id/report`, `/flight-logs`, `/flight-logs/:id`,
  `/settings/security`, `/forbidden`.
- Admin route group: `/admin`, users, drone models, restricted zones, safety rules, audit, and their
  detail routes.
- `ProtectedRoute` wraps workspace; Admin also uses `RoleBoundary(['ADMIN'])`.
- `ViewportShell` is shared by `AppShell` and `AdminShell`; root is `h-screen overflow-hidden`,
  side navigation has its own bounded scroll, header is non-scrolling, and main owns page scroll.
- Mobile navigation uses the shared `Sheet` primitive.

### Feature organization and state

- Feature folders contain local `api`, `types`, `validation`, `components`, `hooks`, and status
  presentation files as needed.
- `QueryProvider` creates one browser `QueryClient`, a fresh server instance, one-minute default
  stale time, and bounded retries for network/server/unknown failures.
- Query key factories exist per substantial domain (`flightPlanQueryKeys`, `analysisQueryKeys`,
  `adminKeys`, dashboard/drone/log keys). Some local keys remain inline.
- Auth state is React context; ephemeral wizard/dialog/form state is component/RHF state. There is
  no Redux/Zustand store.
- Session invalidation removes protected query cache while preserving keys namespaced `public`.

### Forms and mutations

- Forms use `useForm` with `zodResolver`; API payloads are parsed/mapped explicitly.
- Field errors use labels, `aria-invalid`, and `aria-describedby`; longer forms add validation
  summaries and focus the first invalid control.
- Mutations expose loading/disabled states, lock duplicate submit, map safe error codes to
  Vietnamese actions, invalidate feature/dashboard/public-catalog keys as appropriate, and use
  optimistic version fields where the API requires them.
- Shared upload UI is `components/shared/file-upload-button.tsx`; selected-file summaries and error
  states are separate shared components.

### UI, accessibility, and maps

- Tailwind tokens and CSS variables live in `app/globals.css`; `cn` uses `clsx` and
  `tailwind-merge`.
- Radix-backed shared primitives live in `components/ui`, including standardized dialog,
  alert-dialog, sheet, and separator.
- Status output must use `components/status/status-badge.tsx` plus typed presentation maps; status
  meaning includes text/icons and is not color-only.
- Dialog content has bounded viewport height, explicit header/body/footer scroll behavior, focus
  containment, Escape, and close-state controls.
- Controls use 44px-oriented `min-h-11`/`min-w-11` conventions in audited paths.
- MapLibre route and restricted-zone canvases are dynamic client-only chunks with stable loading/
  error boundaries. Coordinate inputs remain available when the map chunk fails.
- Restricted-zone editing uses Terra Draw; route maps use MapLibre markers/sources/layers.
- Responsive planner views switch to labeled tabs; reports switch between mobile cards and desktop
  tables rather than forcing horizontal table scroll.

## 11. Authentication and Security

### Authentication flow

1. Login returns access token, rotating refresh token, expiry, and safe user data.
2. Web stores both tokens in `sessionStorage` through `auth-token-storage.ts`.
3. Authenticated requests send `Authorization: Bearer ...`.
4. A single 401 triggers one shared refresh promise and retries the request once.
5. A session version prevents a stale refresh response from restoring tokens after logout or
   invalidation.
6. Expired/revoked/invalid refresh, locked/archive account, or invalid access session clears local
   tokens and protected query cache.
7. `returnTo` accepts only safe same-origin paths, rejects protocol-relative/external targets,
   fragments, token-like query keys, and USER-to-Admin redirects.

### Backend enforcement

- `AccessTokenAuthGuard` and `RolesGuard` are global `APP_GUARD` providers.
- Roles are `USER` and `ADMIN`; account statuses are `ACTIVE`, `LOCKED`, and `ARCHIVED`.
- Services query by principal/owner and use `OwnershipPolicyService`; foreign resources generally
  return non-disclosing not-found behavior.
- Admin controllers use `@Roles(ADMIN)` and sensitive mutation decorators/guards.
- UI menu filtering and route boundaries do not replace backend enforcement.

### Security controls

- Passwords use configurable bcrypt rounds; password hashes and refresh token hashes are hidden
  from normal selects and never returned.
- Auth rate limits key on connection address plus hashed email/refresh token/user context. Proxy
  trust is disabled unless bounded `TRUST_PROXY_HOPS` is configured.
- Analysis/upload limits key on authenticated user and, where relevant, resource; Redis keys hash
  identifiers. Sensitive limits fail closed on Redis errors.
- CORS is an exact validated origin allowlist; credentials are disabled. If the allowlist is empty,
  CORS is not enabled.
- API middleware sets restrictive CSP, content-type, referrer, opener/resource, permissions, and
  optional production HSTS headers.
- Correlation IDs are validated or generated. Structured JSON logging redacts keys/text matching
  authorization, cookies, passwords, secrets, tokens, credentials, API/access keys, connection
  strings, and JWT patterns.
- API errors redact validation details and hide unexpected stack traces from clients.
- Uploads are bounded, single-file, extension/MIME/content-sniffed, SHA-256-provenanced,
  quarantined, malware-scanned, and only promoted to trusted processing after a clean verdict.
- Production config requires ClamAV mode, HTTPS external provider URLs, and non-empty database/
  object-storage credentials.
- M14 verifier scripts cover client-bundle secret scanning, architecture/mass-assignment, IDOR,
  rate limiting, upload quarantine, and baseline headers.

### Residual risks

- `sessionStorage` bearer tokens remain exposed after a successful same-origin XSS.
- Project documentation records a web CSP need for `'unsafe-inline'`; this reduces XSS defense
  strength and should be reassessed during release/deployment hardening.
- Shared infrastructure can still be targeted for denial of service despite application limits.
- Malware scanners have false-positive/false-negative and signature-freshness risk.
- CORS is not authentication and does not protect non-browser callers.

## 12. Testing and Validation

| Category                  | Framework/Command                               | Scope                                                     | Notes                                                     |
| ------------------------- | ----------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------- |
| API unit                  | `pnpm --filter @skyroute/api test`              | Services, DTOs, policies, providers, guards               | Vitest Node environment                                   |
| API integration/e2e-style | Same API Vitest suite                           | Nest controllers, MySQL-backed flows, ownership           | Several files use `.e2e.spec.ts`; no separate Jest runner |
| Web component             | `pnpm --filter @skyroute/web test`              | Pages, forms, auth, shell, dialogs, maps                  | Vitest + jsdom + Testing Library                          |
| Full tests                | `pnpm test` / `pnpm test:ci`                    | Both workspaces                                           | 100 API and 54 web spec files surveyed                    |
| Coverage                  | `pnpm test:coverage`                            | V8 HTML/text/JSON coverage                                | No repository threshold was found                         |
| Formatting                | `pnpm format:check`                             | Entire repository                                         | Prettier, no writes                                       |
| Lint                      | `pnpm lint`                                     | Entire repository                                         | ESLint, zero warnings allowed                             |
| Typecheck                 | `pnpm typecheck`                                | App, tests, and API scripts                               | Strict base config                                        |
| Production build          | `pnpm build`                                    | API then web                                              | Required by CI                                            |
| Migration validation      | `pnpm migration:show`, `pnpm migration:check`   | Applied/pending schema                                    | Requires configured MySQL                                 |
| Migration CI              | `.github/workflows/ci.yml`                      | Fresh MySQL, run/show/check/idempotency                   | Also verifies M3 spatial/transactions                     |
| Domain verifiers          | Root `verify:m3` through `verify:m14-*` scripts | Real Nest/MySQL/Redis/provider/job contracts              | Inspect each script before runtime use                    |
| UI static verifiers       | `verify:ui-*`, geometry verifier                | Language, motion, dialogs, uploads, badges, geometry      | Web scripts plus focused tests/builds                     |
| Accessibility verifier    | `pnpm verify:m14-accessibility-planner`         | Static audit, focused regressions, production route smoke | Does not replace real browser interaction                 |
| Spatial benchmark         | `pnpm benchmark:m14-spatial`                    | Restricted-zone spatial query performance                 | Requires infrastructure                                   |
| CI                        | GitHub Actions                                  | format, lint, typecheck, tests, build, migrations         | Node/pnpm/MySQL versions are pinned                       |

Standard pre-completion checklist:

```text
pnpm format
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm migration:show
pnpm migration:check
git diff --check
```

Run the task-specific verifier and manual/browser QA in addition to this baseline. This survey ran
none of these commands; it only inspected their definitions and existing evidence files.

## 13. Development Commands

| Task                       | Command                                   | Working directory | Notes                                            |
| -------------------------- | ----------------------------------------- | ----------------- | ------------------------------------------------ |
| Install                    | `pnpm install --frozen-lockfile`          | root              | CI-compatible install                            |
| Create local env templates | documented copy operations in `README.md` | root/apps         | Do not commit real env files                     |
| Start infrastructure       | `pnpm infra:up`                           | root              | Requires `.env.docker` and Docker                |
| Infrastructure status      | `pnpm infra:ps`                           | root              | Read service health                              |
| Development                | `pnpm dev`                                | root              | Runs both apps in parallel                       |
| API development            | `pnpm --filter @skyroute/api dev`         | root              | Nest watch mode                                  |
| Web development            | `pnpm --filter @skyroute/web dev`         | root              | Next dev                                         |
| Build                      | `pnpm build`                              | root              | API then web                                     |
| Format write               | `pnpm format`                             | root              | Modifies files; use only when implementing       |
| Format check               | `pnpm format:check`                       | root              | Read-only validation                             |
| Lint                       | `pnpm lint`                               | root              | Zero warnings                                    |
| Typecheck                  | `pnpm typecheck`                          | root              | Includes API test/scripts configs                |
| Test                       | `pnpm test`                               | root              | Both apps                                        |
| CI tests                   | `pnpm test:ci`                            | root              | Both apps, non-watch                             |
| Migration create           | `pnpm migration:create`                   | root              | Creates an empty migration                       |
| Migration generate         | `pnpm migration:generate`                 | root              | Generates from entity diff; review carefully     |
| Migration apply            | `pnpm migration:run`                      | root              | Uses API DataSource/env resolution               |
| Migration revert           | `pnpm migration:revert`                   | root              | Development recovery only                        |
| Migration status           | `pnpm migration:show`                     | root              | TypeORM status                                   |
| Migration invariant        | `pnpm migration:check`                    | root              | Custom pending/schema checks                     |
| Seed catalog               | `pnpm seed:drone-models`                  | root              | Idempotent behavior is script-defined            |
| Seed zones                 | `pnpm seed:restricted-zones`              | root              | Requires MySQL                                   |
| Seed safety rules          | `pnpm seed:safety-rules`                  | root              | Requires MySQL                                   |
| Verifiers                  | `pnpm verify:<name>`                      | root              | Use exact names in root `package.json`           |
| Stop infrastructure        | `pnpm infra:down`                         | root              | Preserves named volumes                          |
| Reset infrastructure       | `pnpm infra:reset`                        | root              | Destructive; never run without explicit approval |

There is no code-generation script or standalone OpenAPI generation command in the current
manifests.

## 14. Environment Variables

No real `.env` file or value was read during this survey. “Required” below means required by schema
or by the relevant runtime path, not that a production value is present.

| Variable                                                                                                                                                                                                                                   | Required                                | Used by               | Purpose                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- | --------------------- | --------------------------------------------- |
| `NODE_ENV`                                                                                                                                                                                                                                 | Optional/defaulted                      | API                   | Environment mode and production constraints   |
| `API_PORT`                                                                                                                                                                                                                                 | Yes                                     | API                   | HTTP listen port                              |
| `WEB_ORIGIN`                                                                                                                                                                                                                               | Optional                                | API                   | Comma-separated exact CORS origins            |
| `TRUST_PROXY_HOPS`                                                                                                                                                                                                                         | Optional/defaulted                      | API                   | Bounded Express proxy trust                   |
| `SECURITY_HSTS_ENABLED`                                                                                                                                                                                                                    | Optional/defaulted                      | API/web server        | Enable HSTS only behind confirmed HTTPS       |
| `HEALTH_CHECK_TIMEOUT_MS`                                                                                                                                                                                                                  | Optional/defaulted                      | API                   | Dependency health timeout                     |
| `PASSWORD_HASH_ROUNDS`                                                                                                                                                                                                                     | Optional/defaulted                      | API                   | bcrypt cost                                   |
| `JWT_ACCESS_SECRET`                                                                                                                                                                                                                        | Yes                                     | API                   | Access-token signing secret                   |
| `JWT_ACCESS_TTL_SECONDS`                                                                                                                                                                                                                   | Optional/defaulted                      | API                   | Access-token lifetime                         |
| `REFRESH_TOKEN_TTL_SECONDS`                                                                                                                                                                                                                | Optional/defaulted                      | API                   | Refresh-session lifetime                      |
| `AUTH_RATE_LIMIT_KEY_PREFIX`                                                                                                                                                                                                               | Optional/defaulted                      | API                   | Redis auth-limit namespace                    |
| `AUTH_RATE_LIMIT_REGISTER_LIMIT`, `AUTH_RATE_LIMIT_REGISTER_TTL_SECONDS`                                                                                                                                                                   | Optional/defaulted                      | API                   | Register limit/window                         |
| `AUTH_RATE_LIMIT_LOGIN_LIMIT`, `AUTH_RATE_LIMIT_LOGIN_TTL_SECONDS`                                                                                                                                                                         | Optional/defaulted                      | API                   | Login limit/window                            |
| `AUTH_RATE_LIMIT_REFRESH_LIMIT`, `AUTH_RATE_LIMIT_REFRESH_TTL_SECONDS`                                                                                                                                                                     | Optional/defaulted                      | API                   | Refresh limit/window                          |
| `AUTH_RATE_LIMIT_CHANGE_PASSWORD_LIMIT`, `AUTH_RATE_LIMIT_CHANGE_PASSWORD_TTL_SECONDS`                                                                                                                                                     | Optional/defaulted                      | API                   | Password-change limit/window                  |
| `SECURITY_RATE_LIMIT_KEY_PREFIX`                                                                                                                                                                                                           | Optional/defaulted                      | API                   | Sensitive-operation limit namespace           |
| `ANALYSIS_RATE_LIMIT_CREATE_LIMIT`, `ANALYSIS_RATE_LIMIT_CREATE_TTL_SECONDS`                                                                                                                                                               | Optional/defaulted                      | API                   | Analysis creation limit/window                |
| `ANALYSIS_RATE_LIMIT_RETRY_LIMIT`, `ANALYSIS_RATE_LIMIT_RETRY_TTL_SECONDS`                                                                                                                                                                 | Optional/defaulted                      | API                   | Analysis retry limit/window                   |
| `ANALYSIS_RATE_LIMIT_AUXILIARY_LIMIT`, `ANALYSIS_RATE_LIMIT_AUXILIARY_TTL_SECONDS`                                                                                                                                                         | Optional/defaulted                      | API                   | Analysis read/stream/refresh limits           |
| `UPLOAD_RATE_LIMIT_CSV_LIMIT`, `UPLOAD_RATE_LIMIT_CSV_TTL_SECONDS`                                                                                                                                                                         | Optional/defaulted                      | API                   | Flight-log upload limit/window                |
| `UPLOAD_RATE_LIMIT_RESTRICTED_ZONE_LIMIT`, `UPLOAD_RATE_LIMIT_RESTRICTED_ZONE_TTL_SECONDS`                                                                                                                                                 | Optional/defaulted                      | API                   | Zone import limit/window                      |
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE`, `DB_LOGGING`                                                                                                                                                            | Yes                                     | API/TypeORM CLI       | MySQL connection and safe logging toggle      |
| `REDIS_HOST`, `REDIS_PORT`                                                                                                                                                                                                                 | Yes                                     | API                   | Redis, BullMQ, cache, limits, events          |
| `ANALYSIS_WORKER_ENABLED`                                                                                                                                                                                                                  | Optional                                | API                   | Enable analysis worker                        |
| `ANALYSIS_WORKER_CONCURRENCY`                                                                                                                                                                                                              | Optional/defaulted                      | API                   | Analysis worker concurrency                   |
| `ANALYSIS_QUEUE_PREFIX`                                                                                                                                                                                                                    | Optional/defaulted                      | API                   | BullMQ namespace                              |
| `ANALYSIS_JOB_MAX_ATTEMPTS`, `ANALYSIS_JOB_BACKOFF_MS`, `ANALYSIS_JOB_TIMEOUT_MS`                                                                                                                                                          | Optional/defaulted                      | API                   | Analysis retry/timeout policy                 |
| `PROVIDER_MAX_ATTEMPTS`, `PROVIDER_RETRY_BASE_DELAY_MS`, `PROVIDER_RETRY_MAX_DELAY_MS`, `PROVIDER_TOTAL_BUDGET_MS`                                                                                                                         | Optional/defaulted                      | API                   | Shared provider resilience budget             |
| `RESTRICTED_ZONE_WARNING_DISTANCE_METERS`                                                                                                                                                                                                  | Optional/defaulted                      | API                   | Proximity warning threshold                   |
| `WEATHER_PROVIDER`, `WEATHER_API_BASE_URL`, `WEATHER_REQUEST_TIMEOUT_MS`                                                                                                                                                                   | Optional/defaulted                      | API                   | Weather provider selection/endpoint/timeout   |
| `WEATHER_MAX_SAMPLE_POINTS`, `WEATHER_FETCH_CONCURRENCY`                                                                                                                                                                                   | Optional/defaulted                      | API                   | Bounded route sampling                        |
| `WEATHER_CACHE_TTL_SECONDS`, `WEATHER_MAX_STALE_AGE_SECONDS`                                                                                                                                                                               | Optional/defaulted                      | API                   | Weather cache/fallback age                    |
| `WEATHER_MIN_SAMPLE_COVERAGE_RATIO`, `WEATHER_WIND_WARNING_RATIO`                                                                                                                                                                          | Optional/defaulted                      | API                   | Confidence/wind policy                        |
| `WEATHER_PRECIPITATION_WARNING_MM`, `WEATHER_PRECIPITATION_WARNING_PROBABILITY_PERCENT`, `WEATHER_LOW_VISIBILITY_WARNING_METERS`                                                                                                           | Optional/defaulted                      | API                   | Weather warning policy                        |
| `ELEVATION_PROVIDER`, `ELEVATION_API_BASE_URL`, `ELEVATION_REQUEST_TIMEOUT_MS`                                                                                                                                                             | Optional/defaulted                      | API                   | Elevation provider selection/endpoint/timeout |
| `TERRAIN_SAMPLE_INTERVAL_METERS`, `TERRAIN_MAX_SAMPLE_POINTS`                                                                                                                                                                              | Optional/defaulted                      | API                   | Terrain sampling bounds                       |
| `TERRAIN_MIN_CLEARANCE_METERS`, `TERRAIN_ELEVATION_CHANGE_WARNING_METERS`                                                                                                                                                                  | Optional/defaulted                      | API                   | Terrain finding thresholds                    |
| `TERRAIN_MIN_COVERAGE_RATIO`, `TERRAIN_MAX_HORIZONTAL_RESOLUTION_METERS`                                                                                                                                                                   | Optional/defaulted                      | API                   | Terrain confidence policy                     |
| `OBJECT_STORAGE_ENDPOINT`, `OBJECT_STORAGE_REGION`, `OBJECT_STORAGE_ACCESS_KEY`, `OBJECT_STORAGE_SECRET_KEY`, `OBJECT_STORAGE_BUCKET`, `OBJECT_STORAGE_FORCE_PATH_STYLE`                                                                   | Yes                                     | API                   | S3-compatible source-file storage             |
| `FLIGHT_LOG_CSV_MAX_FILE_BYTES`                                                                                                                                                                                                            | Optional/defaulted                      | API                   | CSV upload size bound                         |
| `FLIGHT_LOG_PROCESSING_MAX_ATTEMPTS`, `FLIGHT_LOG_PROCESSING_BACKOFF_MS`, `FLIGHT_LOG_PROCESSING_TIMEOUT_MS`                                                                                                                               | Optional/defaulted                      | API                   | Processing job policy                         |
| `FLIGHT_LOG_PROCESSING_WORKER_ENABLED`, `FLIGHT_LOG_PROCESSING_WORKER_CONCURRENCY`                                                                                                                                                         | Optional/defaulted                      | API                   | Processing worker                             |
| `FLIGHT_LOG_MALWARE_SCANNER_MODE`                                                                                                                                                                                                          | Optional; CLAMAV required in production | API                   | Scanner implementation                        |
| `FLIGHT_LOG_SCAN_HOST`, `FLIGHT_LOG_SCAN_PORT`, `FLIGHT_LOG_SCAN_CONNECTION_TIMEOUT_MS`, `FLIGHT_LOG_SCAN_TIMEOUT_MS`, `FLIGHT_LOG_SCAN_HEALTH_TIMEOUT_MS`, `FLIGHT_LOG_SCAN_HEALTH_CACHE_TTL_SECONDS`, `FLIGHT_LOG_SCAN_MAX_STREAM_BYTES` | Optional/defaulted                      | API                   | ClamAV TCP, health and stream limits          |
| `FLIGHT_LOG_SCAN_MAX_ATTEMPTS`, `FLIGHT_LOG_SCAN_BACKOFF_MS`                                                                                                                                                                               | Optional/defaulted                      | API                   | Scan retry policy                             |
| `FLIGHT_LOG_SCAN_WORKER_ENABLED`, `FLIGHT_LOG_SCAN_WORKER_CONCURRENCY`                                                                                                                                                                     | Optional/defaulted                      | API                   | Scan worker                                   |
| `FLIGHT_LOG_SCAN_INFECTED_RETENTION_SECONDS`, `FLIGHT_LOG_SCAN_FAILED_RETENTION_SECONDS`                                                                                                                                                   | Optional/defaulted                      | API                   | Quarantine retention                          |
| `FLIGHT_LOG_SCAN_CLEANUP_INTERVAL_SECONDS`, `FLIGHT_LOG_SCAN_CLEANUP_BATCH_SIZE`                                                                                                                                                           | Optional/defaulted                      | API                   | Cleanup job bounds                            |
| `JOB_RETENTION_COMPLETED_COUNT`, `JOB_RETENTION_FAILED_COUNT`                                                                                                                                                                              | Optional/defaulted                      | API                   | BullMQ history retention                      |
| `OPERATIONS_QUEUE_BACKLOG_WARNING`, `OPERATIONS_QUEUE_BACKLOG_CRITICAL`                                                                                                                                                                    | Optional/defaulted                      | API                   | Operations alert thresholds                   |
| `NEXT_PUBLIC_API_BASE_URL`                                                                                                                                                                                                                 | Runtime-required                        | Web/browser           | Public API origin; never a credential         |
| `NEXT_PUBLIC_MAP_STYLE_URL`                                                                                                                                                                                                                | Optional with demo fallback             | Web/browser           | Public MapLibre style endpoint                |
| `SKYROUTE_NEXT_DIST_DIR`                                                                                                                                                                                                                   | Optional/internal                       | Next config/verifiers | Isolated Next output directory                |
| `MYSQL_HOST_PORT`, `MYSQL_DATABASE`, `MYSQL_ROOT_PASSWORD`, `MYSQL_ALLOW_EMPTY_PASSWORD`                                                                                                                                                   | Compose contract                        | Docker Compose        | Local MySQL exposure/bootstrap                |
| `REDIS_HOST_PORT`                                                                                                                                                                                                                          | Compose contract                        | Docker Compose        | Local Redis exposure                          |
| `MINIO_API_HOST_PORT`, `MINIO_CONSOLE_HOST_PORT`, `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`, `MINIO_BUCKET`                                                                                                                                 | Compose contract                        | Docker Compose        | Local MinIO and bucket bootstrap              |

API env lookup precedence is environment-specific local, generic local, environment-specific, then
base env under `apps/api`. Validation is centralized in `config/environment.ts`; namespaced config
factories parse the validated scalar environment. TypeORM CLI uses the same file paths and database
option factory as runtime.

External services verified in source/config: MySQL, Redis/BullMQ, S3-compatible storage, Open-Meteo
weather/elevation, ClamAV, and a MapLibre style/tile endpoint. No email service or external identity
provider is implemented.

## 15. Coding Conventions

- Read `AGENTS.md`, `docs/constitution.md`, `docs/spec.md`, `docs/plan.md`, and `docs/tasks.md` before
  changes; precedence is constitution, spec, plan, tasks.
- TypeScript strict mode is mandatory. Avoid `any`; use readonly inputs/results and explicit
  narrowing.
- Use aliases `@api/*` inside API and `@web/*` inside web. Do not create cross-app source imports.
- Backend features are Nest modules with controller/service/entity/DTO boundaries. Inject
  repositories/config/services; use `DataSource.transaction` for multi-record invariants.
- Validate HTTP and environment inputs with Zod. Do not pass request bodies directly into entities
  or accept client-controlled owner/status/audit/provenance fields.
- Use global auth/RBAC plus owner-scoped service queries. Frontend hiding is never sufficient.
- Use standardized API exception codes/envelope and `StructuredLoggerService`; never log request
  credentials, tokens, secrets, raw provider payloads, or entire environments.
- Use migration files for all schema changes. Never enable TypeORM synchronization or edit an
  already-applied migration to evolve production schema.
- Preserve historical references with archive/status lifecycle and `RESTRICT`; do not hard-delete
  report inputs.
- Route/input changes must increment `routeVersion` and make prior analysis outdated.
- Keep hard blockers independent of score and persist reason/evidence/version provenance.
- Frontend features keep API/types/validation/components close to the feature. Query keys should be
  stable factories; invalidate the narrowest owning key and dashboard/public catalog when required.
- Forms use RHF + Zod, explicit default values, accessible labels/errors, form-level safe errors,
  pending locks, and explicit final submit boundaries.
- Use shared `Dialog`, `AlertDialog`, `Sheet`, `FileUploadButton`, `StatusBadge`,
  `ViewportShell`, loading skeletons, and map chunk boundary instead of native one-off substitutes.
- Status presentation comes from typed presentation maps and must include text/icon meaning, not
  color alone.
- Use Lucide icons where available; keep touch targets and focus-visible behavior from the shared UI
  system.
- Map components must remain dynamically loaded and preserve coordinate editing on map failure.
- Tests use `*.spec.ts`/`*.spec.tsx` under each app's `test/`; web mocks `nextjs-toploader/app` to
  Next navigation in shared setup.
- Prettier conventions: LF, 2 spaces, semicolons, single quotes, 100-character width.
- Do not add future-phase functionality, hardcode secrets, expand architecture, reset user changes,
  or run destructive `infra:reset` without explicit approval.

## 16. Important Files

| File/Directory                                                         | Why it matters                                                 |
| ---------------------------------------------------------------------- | -------------------------------------------------------------- |
| `AGENTS.md`                                                            | Mandatory repository workflow and engineering constraints      |
| `docs/constitution.md`                                                 | Highest-priority safety, state, provenance, and MVP principles |
| `docs/spec.md`                                                         | Product behavior and acceptance source of truth                |
| `docs/plan.md`                                                         | Architecture, schema, API, and implementation decisions        |
| `docs/tasks.md`                                                        | Milestones and completion state; M15 remains open              |
| `package.json`                                                         | Root commands and verifier entry points                        |
| `apps/api/package.json`                                                | API migration, seed, test, and verifier commands               |
| `apps/web/package.json`                                                | Web dependencies and UI verifiers                              |
| `.github/workflows/ci.yml`                                             | Actual automated quality/migration gates                       |
| `docker-compose.yml`                                                   | Local MySQL/Redis/MinIO topology                               |
| `apps/api/src/config/environment.ts`                                   | Central environment schema and file precedence                 |
| `apps/api/src/database/database.config.ts`                             | Runtime TypeORM options                                        |
| `apps/api/src/database/data-source.ts`                                 | CLI DataSource using runtime option factory                    |
| `apps/api/src/database/migrations/`                                    | Authoritative schema evolution                                 |
| `apps/api/src/app.module.ts`                                           | Backend composition and global middleware                      |
| `apps/api/src/common/auth/authorization.module.ts`                     | Global auth and role enforcement                               |
| `apps/api/src/common/http/api-exception.filter.ts`                     | Public error contract                                          |
| `apps/api/src/common/logging/structured-logger.service.ts`             | Structured/redacted logging                                    |
| `apps/api/src/modules/flight-plans/`                                   | Plan state, route, report, ownership, transactions             |
| `apps/api/src/modules/analyses/`                                       | Snapshot, queue, worker, outputs, SSE                          |
| `apps/api/src/modules/safety-rules/`                                   | Hard blockers, scoring, rule provenance                        |
| `apps/api/src/modules/flight-logs/`                                    | Upload quarantine, scanning, processing, metrics               |
| `apps/web/src/app/layout.tsx`                                          | Global web providers                                           |
| `apps/web/src/components/shared/viewport-shell.tsx`                    | Shared workspace/Admin viewport scroll boundary                |
| `apps/web/src/features/auth/providers/auth-provider.tsx`               | Browser session/refresh/request behavior                       |
| `apps/web/src/features/auth/api/api-client.ts`                         | REST/SSE base client and safe errors                           |
| `apps/web/src/features/navigation/navigation.ts`                       | Single role-aware navigation registry                          |
| `apps/web/src/features/flight-plans/components/flight-plan-wizard.tsx` | Main planning workflow                                         |
| `apps/web/src/features/flight-plans/components/route-editor.tsx`       | Route/analysis UI coordination                                 |
| `apps/web/src/features/admin/api/admin-api.ts`                         | Admin client contracts/query keys                              |
| `apps/web/src/components/ui/`                                          | Shared Radix/shadcn-style primitives                           |
| `apps/web/src/components/status/`                                      | Shared semantic status system                                  |
| `apps/web/test/vitest.config.ts` / `apps/api/test/vitest.config.ts`    | Test environments and aliases                                  |

## 17. Documentation Map

| Documentation                                  | Topic                                                     | Update assessment / source of truth                                                              |
| ---------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `docs/constitution.md`                         | Mandatory product/engineering law                         | Authoritative                                                                                    |
| `docs/spec.md`                                 | MVP product scope, workflows, acceptance                  | Authoritative for behavior                                                                       |
| `docs/plan.md`                                 | Intended architecture/schema/API                          | Strong design source; verify against source for implementation status                            |
| `docs/tasks.md`                                | Milestone dependencies/status                             | M0-M14 checked, M15 open; final “first task M0.1” section is stale boilerplate                   |
| `docs/adr/0001-mysql8-typeorm.md`              | MySQL/TypeORM decision                                    | Consistent with source                                                                           |
| `docs/environment-configuration.md`            | Env ownership/loading                                     | Cross-check with `environment.ts` and example files                                              |
| `docs/m3-*` through `docs/m14-*`               | Milestone contracts, coverage, runbooks                   | Useful evidence; commands/source remain final implementation truth                               |
| `docs/m14-runtime-resilience-observability.md` | Retry/DLQ/metrics/runbooks                                | Current source-aligned operational design                                                        |
| `docs/m14-security-baseline.md`                | Threats and controls                                      | Current baseline; some residual-risk prose predates completed M14.3                              |
| `docs/m14-accessibility-planner.md`            | Planner/accessibility behavior                            | Explicitly identifies manual browser gaps                                                        |
| `docs/ui-*.md`                                 | Dialog, motion, upload, badge, language, geometry systems | Use with shared component source and verifier scripts                                            |
| `README.md`                                    | Setup and common commands                                 | Partially stale: says business API routes are unimplemented and shows only a subset of verifiers |

Topic-specific truth hierarchy:

- Product/safety: constitution then spec.
- Task status: tasks, corroborated by source/tests/commits.
- Database: migrations and entities, then ADR/plan.
- API: controllers/DTOs/services and tests.
- Frontend: routes/features/shared components and tests.
- Commands: package manifests and CI.
- Runtime environment: config schemas and example files.

No Swagger/OpenAPI setup or generated contract was found. `M15.8` explicitly leaves OpenAPI and
release documentation unfinished.

## 18. Current Git Worktree

### Survey handoff document

- **Goal:** create this repository context handoff.
- **Modified files:** none.
- **New files:** `PROJECT_CONTEXT_HANDOFF.md`.
- **Deleted files:** none.
- **Status:** documentation-only work created by this survey.
- **Validation:** content and final Git status must be checked; no source/test/build command is
  necessary for this Markdown-only addition.

### Pre-existing task/feature changes

There were none. Before creating this document:

- `git status --short` was empty.
- `git diff` and `git diff --cached` had no content.
- No staged, modified, added, deleted, renamed, or untracked files existed.

The latest restricted-zone geometry/status work is committed at HEAD and is not an uncommitted
worktree task.

### Generated or Suspicious Artifacts

None were present in Git status. Generated/dependency output was excluded from the survey tree.

### Unclassified Changes

None.

## 19. Current Work in Progress

- **Task inferable from worktree:** none; the pre-survey worktree was clean.
- **Latest completed/committed theme:** shared status badges and restricted-zone geometry editor.
- **Next documented milestone:** M15, “Test, nghiệm thu, tài liệu và release MVP.”
- **Unchecked work:** M15.1 through M15.10, including full unit/integration/E2E acceptance,
  acceptance-criteria reconciliation, complete quality/migration gates, README/env/migration/seed/
  OpenAPI documentation, deployment/rollback guidance, disclaimers, release checklist, and MVP tag.
- **Validation evidence at HEAD:** test files, verifier scripts, CI definitions, and milestone
  coverage docs exist; this survey did not run them and did not query remote CI status.
- **Manual QA still explicitly required by docs:** Chrome visual/interaction checks at desktop,
  tablet, and mobile widths; keyboard-only flow; 200% zoom; reduced motion; production MapLibre
  style; screen-reader announcement/focus order; real WebGL and network/chunk-failure behavior.
- **Known compiler/test error:** none visible from clean Git/source inspection, but pass status is
  unknown until commands run.
- **Do not undo:** no uncommitted implementation exists. Preserve HEAD behavior and this handoff
  unless the user explicitly requests changes.

The exact first M15 task to execute cannot be proven from repository state. `docs/tasks.md` orders
M15.1 first, but M15 tasks may be batched only when the user explicitly chooses scope.

## 20. Known Issues and Risks

| Severity | Area                | Issue                                                                                                                      | Evidence                                             | Recommended action                                                                                  |
| -------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| High     | Release readiness   | M15 acceptance/release is entirely unchecked                                                                               | `docs/tasks.md` M15.1-M15.10                         | Do not claim MVP release until task-specific tests, acceptance, docs, and manual QA pass            |
| Medium   | Validation evidence | HEAD was not validated during this survey; remote CI status is unknown                                                     | Survey command log; no test/build run                | Start next task with clean status, then run targeted/full gates appropriate to M15                  |
| Medium   | Browser QA          | No Playwright/browser automation dependency; visual, WebGL, focus, screen-reader, physical touch checks remain manual      | `docs/m14-accessibility-planner.md`                  | Execute documented Chrome viewport/accessibility matrix before release                              |
| Medium   | Security            | Bearer tokens in `sessionStorage` remain readable after same-origin XSS; documented CSP includes `'unsafe-inline'` risk    | Auth storage source; `docs/m14-security-baseline.md` | Keep bundle scan/CSP review in release security validation; never add token logging                 |
| Medium   | Operations          | Metrics, error groups, and alert state reset on API restart; Admin view is not external paging                             | `docs/m14-operations-test-coverage.md`               | Document deployment monitoring limitations and integrate external monitoring if release requires it |
| Medium   | Documentation       | README says business API routes are not implemented                                                                        | `README.md:210-211` versus controllers/modules       | Correct under M15.8, not in unrelated tasks                                                         |
| Medium   | API contract        | No OpenAPI artifact/client generation is present; web mirrors API types manually                                           | Manifests/source search; M15.8 open                  | Add/complete OpenAPI only within approved M15.8 scope and reconcile clients                         |
| Low      | Task documentation  | `tasks.md` still recommends M0.1 even though M0-M14 are complete                                                           | `docs/tasks.md:307-316`                              | Update during M15 documentation work                                                                |
| Low      | Script drift        | `verify:m5-queue` and `verify:m5-streaming` point to the foundation script; `verify:m11-complete` invokes processing twice | `apps/api/package.json`                              | Audit intended verifier coverage before relying on these aliases                                    |
| Low      | Map dependency      | Route/Admin maps fall back to the public MapLibre demo style if env is absent                                              | two map canvas sources                               | Set `NEXT_PUBLIC_MAP_STYLE_URL` explicitly for deployed environments and test availability          |
| Low      | Operations recovery | Generic raw DLQ replay is intentionally unsupported                                                                        | M14 operations docs/source                           | Use domain retry paths that reload current authoritative state                                      |
| Low      | Scanner accuracy    | Antivirus false positives/negatives and signature freshness remain external operational risks                              | `docs/m14-upload-quarantine.md`                      | Monitor scanner health/signatures and preserve fail-closed quarantine behavior                      |

No raw TODO/FIXME markers were found in application source during the survey. That does not prove
absence of functional defects.

## 21. Recommended Next Steps

1. Confirm which M15 task or approved batch is next; default to the documented order beginning with
   M15.1 rather than changing product code opportunistically.
2. Re-check `git status --short`, branch, and HEAD, then read the relevant constitution/spec/plan/
   task sections before any implementation or validation.
3. Run targeted unit suites for state machine, route calculation, battery, safety rules, and
   confidence, recording exact commands/results for M15.1.
4. Bring up isolated development infrastructure and execute MySQL spatial, migration/constraint/
   transaction, Redis/BullMQ, provider fallback, RBAC, and ownership integration coverage for
   M15.2.
5. Execute the M15.3-M15.5 E2E workflows using isolated data and cleanup; do not infer E2E success
   from component tests.
6. Reconcile every MVP acceptance criterion in `spec.md` section 11 with concrete test/manual
   evidence (M15.6).
7. Run format check, lint, typecheck, full tests, production build, migration run/show/check, and
   task verifiers (M15.7). Fix only evidenced failures in approved scope.
8. Complete stale README/OpenAPI/environment/migration/seed and deployment/rollback documentation
   under M15.8-M15.9.
9. Perform the documented real-Chrome accessibility/responsive/MapLibre matrix, verify landing and
   report disclaimers, then create the release checklist/tag only after all P0 gates pass.

## 22. Instructions for the Next AI Agent

1. Read, in order: `AGENTS.md`, `docs/constitution.md`, `docs/spec.md`, `docs/plan.md`,
   `docs/tasks.md`, then this handoff and task-specific docs.
2. Run read-only orientation first: `git status --short`, `git status --branch`, `git diff`,
   `git diff --cached`, and inspect recent commits. Never reset/revert work you did not create.
3. Treat constitution/spec as behavior authority, migrations/entities as database authority,
   controllers/DTOs/services as API authority, and manifests/CI as command authority.
4. Do not infer current validation from checked boxes or existing tests. Record exact commands and
   results in the task report.
5. Keep task scope explicit. M15 is open; do not add Phase 2 features, refactor architecture, or
   modify product behavior while performing acceptance unless a verified defect requires it.
6. Preserve global backend auth/RBAC, ownership predicates, strict Zod boundaries, migration-only
   schema evolution, archive/provenance semantics, analysis outdated behavior, and blocker-vs-score
   separation.
7. Reuse shared web abstractions (`ViewportShell`, dialogs/sheets, upload controls, status
   presentations, query provider, auth API client, map chunk boundaries). Do not implement native
   duplicate controls.
8. Never read, print, commit, or log real `.env` values. Use example variable names and isolated
   test credentials. Do not expose tokens/passwords/provider payloads in tests or errors.
9. Inspect verifier implementation before execution. Several aliases appear duplicated; verify that
   a command actually covers the acceptance claim.
10. Do not run `pnpm infra:reset`, delete volumes/data, revert migrations, commit, push, or tag
    without explicit user authorization.
11. Mark a task complete only when all acceptance criteria, required automated gates, runtime
    verification, cleanup, and documented manual checks for that task are satisfied or explicitly
    reported as blockers.
12. If local infrastructure or browser tooling is unavailable, state exactly which check was not
    run; never replace runtime evidence with a claim based on static inspection.

## 23. Open Questions

### Which M15 task should be executed first in the next coding turn?

- **Unknown:** whether the owner wants strict M15.1 order or a deliberate batch.
- **Checked:** `docs/tasks.md` orders M15.1-M15.10, but the worktree contains no active task diff.
- **Why unresolved:** task selection is a product/workflow decision not encoded by Git.
- **Who can answer:** repository owner/user.

### Did CI pass for commit `f700344`?

- **Unknown:** remote workflow status at current HEAD.
- **Checked:** local workflow definition and Git branch/remote only.
- **Why unresolved:** this survey did not query GitHub or run the full local suite.
- **Who can answer:** GitHub Actions or a fresh local validation run.

### What are the production deployment topology and operational SLOs?

- **Unknown:** hosting platform, process count, TLS/proxy topology, external metrics/paging, backup/
  restore targets, and concrete SLOs.
- **Checked:** Compose, config schema, M14 runbooks, README, CI, and operations docs.
- **Why unresolved:** repository documents local infrastructure and application behavior, not a
  selected production platform.
- **Who can answer:** deployment owner/operations team; M15.9 should record it.

### Which production map style/tile service will replace or approve the demo fallback?

- **Unknown:** final production URL/provider, availability terms, and attribution policy.
- **Checked:** web example env and both map canvas implementations.
- **Why unresolved:** source supports an env override but does not identify a production provider.
- **Who can answer:** product/deployment owner.

### Is OpenAPI expected to be generated from Nest decorators or maintained separately?

- **Unknown:** the intended OpenAPI authoring workflow.
- **Checked:** manifests, controllers, dependencies, scripts, docs, and M15.8.
- **Why unresolved:** M15.8 requires OpenAPI, but no Swagger dependency/configuration currently
  establishes the approach.
- **Who can answer:** technical owner before implementing M15.8.

## 24. Evidence and Confidence

### High confidence

- Git branch, HEAD, remote, clean pre-survey worktree, no submodules.
- pnpm workspace shape, application count, scripts, dependency versions, TypeScript aliases, CI
  versions, and Compose services.
- Next/Nest entry points, route groups, providers, API controllers, global guards, CORS, headers,
  error envelope, structured logging/redaction, and token refresh behavior.
- MySQL/TypeORM configuration, disabled synchronization, 28 entities, 33 migrations, spatial types,
  transaction usage, and seed entry points.
- Domain modules, frontend feature folders, test framework/configuration, and surveyed test-file
  counts.
- M0-M14 checked and M15 unchecked in `docs/tasks.md`.
- Absence of pre-existing staged/unstaged/untracked changes.

### Medium confidence

- The summarized business workflows and dependency direction: inferred from multiple matching
  controllers, services, entities, web features, tests, and docs, but this handoff does not reproduce
  every branch in those services.
- Existing milestone verifier coverage: scripts and coverage docs were inspected, but the commands
  were not executed during this survey.
- Documentation freshness assessments: based on direct conflicts such as README business-route
  wording and stale task footer.
- The next logical work being M15: established by task status, but exact task selection is not
  encoded in Git.

### Low confidence / not established

- Current pass/fail state of format, lint, typecheck, tests, build, migrations, and runtime
  verifiers at HEAD.
- Remote CI result for HEAD.
- Production deployment, secrets/config values, service availability, database migration state,
  data volume, queue backlog, provider health, and object-storage contents.
- Real browser visual behavior, screen-reader output, physical touch ergonomics, and production
  MapLibre rendering.
- Release readiness: M15 is incomplete and no acceptance run was performed here.

All sensitive configuration discussion is limited to variable names and purpose. No real credential,
token, private key, connection string, or `.env` value was read or reproduced.
