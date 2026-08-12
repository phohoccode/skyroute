# Environment configuration

SkyRoute keeps application configuration with the application that consumes it. The workspace
root is reserved for Docker Compose interpolation and workspace tooling. Never place credentials
in a `NEXT_PUBLIC_*` variable or commit a local environment file.

## Local files

Create the local files from the repository root.

```powershell
Copy-Item .env.docker.example .env.docker
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env.local
```

The equivalent POSIX commands are:

```bash
cp .env.docker.example .env.docker
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

| Scope | Template | Local file | Consumer |
| --- | --- | --- | --- |
| API | `apps/api/.env.example` | `apps/api/.env` | NestJS, TypeORM CLI, API seeds and verifiers |
| Web | `apps/web/.env.example` | `apps/web/.env.local` | Next.js |
| Infrastructure | `.env.docker.example` | `.env.docker` | Docker Compose interpolation |

Local files are ignored by Git. Test-specific files such as `apps/api/.env.test` and
`apps/web/.env.test` are supported by the frameworks but are not required today because tests and
verifiers inject deterministic values through their process environment.

## API configuration

The API resolves environment files relative to `apps/api`, independent of the shell working
directory. For `NODE_ENV=development`, precedence is:

1. `apps/api/.env.development.local`
2. `apps/api/.env.local`
3. `apps/api/.env.development`
4. `apps/api/.env`

The environment name changes for `test` and `production`. Existing process variables have higher
priority than file values. NestJS runtime and the TypeORM DataSource use the same path resolver and
the same database validator, so root and filtered migration commands target the same configured
database.

`apps/api/.env.example` is the canonical variable inventory. It groups:

- application, CORS, proxy, HSTS and health settings;
- MySQL connection and logging settings;
- JWT, password hashing and refresh-session settings;
- authentication, analysis and upload rate limits;
- Redis, BullMQ workers, retries, timeouts, retention and alert thresholds;
- weather, terrain and geocoding provider URLs, credentials, budgets, sampling and cache policy;
- S3-compatible object storage credentials;
- CSV bounds, malware scanning, quarantine retention and cleanup settings.

Database passwords, JWT signing material and object-storage access keys are secrets. Supply them
through the deployment platform's secret manager in production. Open-Meteo endpoints currently do
not require provider credentials; do not add query-string keys to their configured URLs. MapTiler
geocoding does require `GEOCODING_API_KEY`; keep it in the API environment or deployment secret
manager and never expose it through a `NEXT_PUBLIC_*` variable. The configured base URL must not
contain credentials or query parameters.

## Web configuration

Next.js loads `apps/web/.env.local` and its standard environment-specific variants natively. The
Web app does not load root or API files.

Only these values are exposed to browser code:

```dotenv
NEXT_PUBLIC_API_BASE_URL=http://localhost:3001
NEXT_PUBLIC_MAP_STYLE_URL=https://tiles.openfreemap.org/styles/liberty
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_ALLOW_INDEXING=false
NEXT_PUBLIC_DEBUG_FLIGHT_PLAN_WIZARD=false
NEXT_PUBLIC_MAP_DEBUG=0
```

`NEXT_PUBLIC_*` values are embedded at build time. Build each deployable Web artifact with the
public URLs for its target environment. `NEXT_PUBLIC_ALLOW_INDEXING` must remain `false` for local,
staging, and preview builds. Set it to `true` only for the main production deployment together with
an HTTPS `NEXT_PUBLIC_SITE_URL`; the build fails when indexing is enabled without a valid public
site URL. `OBJECT_STORAGE_ENDPOINT` is a server/build setting used to allow the exact
browser-reachable signed Template Media origin in Web `img-src`; it must match the endpoint used by
the API signer but contains no credential. `SECURITY_HSTS_ENABLED` is a Web server/build setting and
is not exposed to browser code; enable it only after HTTPS termination is confirmed. The
`SKYROUTE_NEXT_DIST_DIR` variable is injected only by isolated verifier processes and does not
belong in a persistent env file.

The two debug flags are browser-visible diagnostics only. Keep them disabled in production; they
must never contain credentials or user data.

The default MapLibre style is OpenFreeMap Liberty. It uses OpenMapTiles data derived from
OpenStreetMap, includes roads, water, administrative/place labels, and does not require an API key.
MapLibre displays the attribution supplied by the provider's TileJSON. Deployments may override the
style with `NEXT_PUBLIC_MAP_STYLE_URL`; the configured style and its tiles, glyphs, and sprites must
be HTTPS-accessible from the browser and allowed by the Web Content Security Policy.

## Docker Compose

The current Compose file runs local MySQL, Redis and MinIO infrastructure only. It reads
`.env.docker` explicitly through the `infra:*` scripts. Its variables are:

```text
MYSQL_HOST_PORT, MYSQL_DATABASE, MYSQL_ROOT_PASSWORD, MYSQL_ALLOW_EMPTY_PASSWORD
REDIS_HOST_PORT
MINIO_API_HOST_PORT, MINIO_CONSOLE_HOST_PORT, MINIO_ROOT_USER, MINIO_ROOT_PASSWORD, MINIO_BUCKET
```

Compose interpolation values are not automatically application runtime values. Keep matching local
contracts aligned, especially `MYSQL_HOST_PORT`/`DB_PORT`, `MYSQL_DATABASE`/`DB_DATABASE`, and
`MYSQL_ROOT_PASSWORD`/`DB_PASSWORD`. If API or Web containers are added later, pass only the
service-specific env file; never attach the API env file to a Web container.

## Commands and isolation

All commands can run from the workspace root; no manual `cd` is required.

```bash
pnpm dev
pnpm --filter @skyroute/api dev
pnpm --filter @skyroute/web dev
pnpm migration:show
pnpm migration:run
pnpm migration:check
pnpm verify:m14-client-bundle
```

API seeds and verifiers first use the API env resolver. Verifiers then override database names,
queue prefixes, ports and test secrets in their own process where isolation is required. Some
infrastructure verifiers also read `.env.docker` for local MinIO bootstrap credentials. They do not
rewrite persistent env files and clean temporary databases, queues, processes and build outputs.

The M14 client-bundle verifier intentionally injects unique secret canaries into its isolated Next
build and scans emitted browser/server artifacts. This verifies that backend variable names and
values are not serialized into client output. Application code must never enumerate, serialize or
log the complete `process.env` object.

## Production checklist

- Keep local env files and credentials out of Git.
- Use a secret manager for API secrets and rotate them outside the repository.
- Build Web assets with the required `NEXT_PUBLIC_*` values and the exact browser-reachable
  `OBJECT_STORAGE_ENDPOINT` used for signed Template Media.
- Validate CORS origins and HTTPS termination before enabling HSTS.
- Run migrations with the same API runtime database settings before deployment.
- Run the security baseline and client-bundle canary verifier for release candidates.
