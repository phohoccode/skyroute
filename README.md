# SkyRoute

SkyRoute is a pnpm workspace for the SkyRoute drone flight planning MVP. The
repository currently contains the technical foundation for the web app, API,
local infrastructure, database migrations and quality checks. Business
modules are added incrementally according to `docs/tasks.md`.

## Technology

- pnpm workspace
- Next.js and React with TypeScript strict mode
- Tailwind CSS, shadcn/ui and TanStack Query
- React Hook Form and Zod
- NestJS API
- MySQL 8 with InnoDB, TypeORM and `mysql2`
- Redis
- MinIO as local S3-compatible object storage
- Vitest
- Docker Compose

## Prerequisites

- Node.js 20.9 or newer
- pnpm 10.14.0
- Docker Desktop or Docker Engine with Docker Compose
- Git, when cloning or working with the repository history

This project uses MySQL 8 in Docker for local development. XAMPP and MariaDB
are not required and are not supported by the local setup instructions.

## Repository structure

```text
apps/web             Next.js web application
apps/api             NestJS API and TypeORM migrations
docs                 Product and implementation documentation
.github/workflows    GitHub Actions CI
docker-compose.yml   Local MySQL, Redis and MinIO services
```

## Initial setup

Install dependencies from the repository root:

```bash
pnpm install --frozen-lockfile
```

Create local environment files. In Windows PowerShell:

```powershell
Copy-Item .env.docker.example .env.docker
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env.local
```

On macOS or Linux:

```bash
cp .env.docker.example .env.docker
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

The files have different purposes:

- `apps/api/.env.example` is the API runtime configuration template.
- `apps/web/.env.example` contains only Web server settings and browser-safe public values.
- `.env.docker.example` is the Docker Compose infrastructure template.
- `apps/api/.env`, `apps/web/.env.local` and `.env.docker` are local files and must not be
  committed.
- Environment-specific API files such as `apps/api/.env.local` or
  `apps/api/.env.development` are local overrides.

See [Environment configuration](docs/environment-configuration.md) for load order,
build-time versus runtime behavior, verifier isolation and production guidance.

Keep the database settings aligned between the two local files:

- `DB_PORT` and `MYSQL_HOST_PORT`
- `DB_DATABASE` and `MYSQL_DATABASE`
- `DB_PASSWORD` and `MYSQL_ROOT_PASSWORD`

The blank values in the example files are development placeholders. Use
separate credentials for production and never commit real secrets.

## Local infrastructure

Start MySQL 8, Redis and MinIO, including the idempotent bucket initialization:

```bash
pnpm infra:up
```

Inspect service status or follow logs:

```bash
pnpm infra:ps
pnpm infra:logs
```

The default loopback endpoints are:

| Service       | Endpoint                |
| ------------- | ----------------------- |
| MySQL 8       | `localhost:3306`        |
| Redis         | `localhost:6379`        |
| MinIO API     | `http://localhost:9000` |
| MinIO console | `http://localhost:9001` |

If port `3306` is occupied, change `MYSQL_HOST_PORT` in `.env.docker` and set
`DB_PORT` in `apps/api/.env` to the same available port. Do not stop an unrelated
database service just to free the port.

Stop services while preserving their named volumes:

```bash
pnpm infra:down
```

Remove the local MySQL, Redis and MinIO volumes only when their data is no
longer needed:

```bash
pnpm infra:reset
```

`infra:reset` is destructive for local infrastructure data and is not needed
for normal development.

## Database migrations

TypeORM migrations are the source of schema changes. `synchronize` is disabled.
After MySQL is healthy, inspect and apply migrations from the repository root:

```bash
pnpm migration:show
pnpm migration:run
pnpm migration:check
pnpm seed:drone-models
pnpm seed:restricted-zones
```

`migration:check` exits with a failure status when pending migrations remain.
Run a migration revert only when its data impact is understood and only against
a development database:

```bash
pnpm migration:revert
```

`seed:drone-models` is idempotent: it creates only missing `SkyRoute Demo`
drone-model versions and never overwrites existing records. The profiles are
demo data, not manufacturer specifications.

`seed:restricted-zones` is also idempotent. It imports only missing
`SkyRoute Demo` source ID/version pairs, normalizes GeoJSON `Polygon` input to
`MultiPolygon`, and never overwrites, unarchives, or silently changes an
existing zone. The fixtures are fictional demo data, not official aviation or
legal airspace data. GeoJSON coordinates are always `[longitude, latitude]`;
database geometry uses MySQL SRID 4326 with explicit `long-lat` axis order.
Zone validity follows `[validFrom, validUntil)`: the start is inclusive and a
non-null end is exclusive.

Do not run development credentials against production.

## Weather provider

The MVP weather adapter uses the [Open-Meteo Forecast API](https://open-meteo.com/en/docs)
through the server-side `OPEN_METEO` provider. It requests UTC hourly forecasts only,
never browser credentials or a user-supplied provider URL. Open-Meteo does not require
an API key for this endpoint. Configure its allowlisted base URL and timeout in
`apps/api/.env`:

```env
WEATHER_PROVIDER=OPEN_METEO
WEATHER_API_BASE_URL=https://api.open-meteo.com/v1/forecast
WEATHER_REQUEST_TIMEOUT_MS=5000
```

The normalized contract uses metres per second for wind, degrees for wind direction,
millimetres for precipitation, Celsius for temperature, metres for visibility, and
UTC ISO timestamps. Missing source values remain `null`; they are never converted to
zero. The adapter accepts a future target time up to 16 days ahead, selects the nearest
hourly record deterministically, and records the actual forecast time and offset. It
does not substitute current conditions or a last-known forecast.

Forecast source data is subject to [Open-Meteo's license and attribution requirements](https://open-meteo.com/en/license).
The route planner displays server-provided weather cards with required attribution,
timestamps, freshness and confidence context. A forecast supports planning only and is
not an aviation safety guarantee. See [the M7 weather policy](docs/m7-weather-provider.md)
and [M7 test coverage](docs/m7-test-coverage.md).

## Run the applications

Run the web and API together:

```bash
pnpm dev
```

Default URLs:

- Web: <http://localhost:3000>
- API: <http://localhost:3001>
- API health: <http://localhost:3001/health>
- MinIO console: <http://localhost:9001>

The health endpoint returns HTTP 200 when the API, MySQL and Redis checks are
healthy, and HTTP 503 when a dependency is unavailable. Business API routes
are not implemented yet, so they may return HTTP 404.

Run one application separately when needed:

```bash
pnpm --filter @skyroute/web dev
pnpm --filter @skyroute/api dev
```

## Quality checks

Run the repository checks from the root:

```bash
pnpm format
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm test:ci
pnpm test:coverage
pnpm verify:m7-provider
pnpm build
```

`format` writes Prettier formatting. `format:check`, `lint` and `typecheck`
validate source quality. `test`, `test:ci` and `test:coverage` run the Vitest
suites in the workspace. `build` verifies production builds for both apps.

## CI

GitHub Actions runs for pull requests and pushes to `main`. The workflow
checks frozen dependency installation, formatting, lint, TypeScript, tests and
production builds. A separate MySQL 8 job runs migrations, verifies that no
migrations are pending and runs the migration command again to check
idempotency.

The workflow is defined in [`.github/workflows/ci.yml`](.github/workflows/ci.yml).
Its successful execution must be confirmed on GitHub after a push or pull
request; local validation alone is not a GitHub runner result.

## Troubleshooting

### Docker is not running

Start Docker Desktop or Docker Engine, then run `pnpm infra:up` again. Use
`pnpm infra:ps` and `pnpm infra:logs` to inspect service health.

### MySQL is not healthy or migrations fail

Confirm that the MySQL container is healthy, that `apps/api/.env` matches
`.env.docker`, and that `DB_PORT` is available. Then run
`pnpm migration:show` followed by `pnpm migration:run`.

### Environment validation fails

Ensure `apps/api/.env` exists and contains the required values from
`apps/api/.env.example`.
Ports must be numeric, boolean values must use the accepted `true`/`false`
forms, and production must provide non-empty database and object-storage
credentials.

### `/health` returns 503

Check MySQL and Redis with `pnpm infra:ps`. A 503 indicates that one of those
dependencies is unavailable or timed out; inspect the service logs before
retrying.
