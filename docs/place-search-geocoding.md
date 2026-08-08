# Place search and geocoding

SkyRoute Route Editor uses a server-side MapTiler Geocoding adapter. The browser calls the
authenticated `GET /geocoding/search` endpoint and never receives the MapTiler API key or a raw
provider response.

## Search lifecycle

The Web app waits for at least three characters, debounces input for 300 ms, and uses TanStack
Query cancellation, short-lived query caching, and no focus refetch or polling. Selecting a result
creates only a neutral preview marker. It does not change React Hook Form state, route GeoJSON,
draft state, or analysis input. Explicit confirmation calls the existing waypoint command boundary,
which applies the same altitude, speed, and hover defaults as map and manual entry.

## API and provider policy

`GET /geocoding/search` accepts `q`, `limit`, optional two-letter `country`, and optional `lat/lng`
proximity. Zod bounds query length, result count, and coordinates. The endpoint is authenticated and
uses the existing Redis-backed security rate limiter per user. The provider adapter enforces a
server timeout, response size/content-type/schema validation, and safe error mapping.

The adapter first requests Vietnam-biased results. If that query returns no results, it retries
without the country filter so search is not globally restricted. Viewport center is sent as
proximity when the map has reported valid bounds. Search does not request browser geolocation
permission.

MapTiler requires an account/API key and has plan-specific quotas. Production deployments must
review the current MapTiler Geocoding terms and quota for their traffic. The UI preserves links to
MapTiler and OpenStreetMap attribution. The public Nominatim service was not selected because its
usage policy prohibits client-side autocomplete and limits heavy use; it is not a production
fallback.

## Environment

Configure these only in `apps/api/.env` or the deployment secret/configuration system:

```dotenv
GEOCODING_PROVIDER=MAPTILER
GEOCODING_API_BASE_URL=https://api.maptiler.com/geocoding
GEOCODING_API_KEY=
GEOCODING_REQUEST_TIMEOUT_MS=5000
GEOCODING_COUNTRY_BIAS=vn
GEOCODING_RATE_LIMIT_SEARCH_LIMIT=30
GEOCODING_RATE_LIMIT_SEARCH_TTL_SECONDS=60
```

`GEOCODING_API_KEY` must never use a `NEXT_PUBLIC_*` name. With an empty key, the API returns the
safe `GEOCODING_UNAVAILABLE` error and the Web app keeps map/manual coordinate entry available.

Restart the API after changing any geocoding variable because provider configuration is loaded at
NestJS startup:

```bash
pnpm --filter @skyroute/api dev
```

## Diagnostics and troubleshooting

At startup the API emits a structured diagnostic containing only the provider, sanitized hostname
and base path, timeout, and `configured: true|false`. It never logs the API key or a URL containing
the key. A blank `GEOCODING_API_KEY` leaves this optional feature unavailable without marking the
whole API unhealthy; the startup warning states that place search will return a safe `503`.

Provider failures are classified internally as configuration missing, authentication rejected,
rate limited, timeout, network error, invalid response, or upstream unavailable. The structured
failure log includes the request correlation ID, duration, safe HTTP status/network code, and
failure type. The public response remains `GEOCODING_UNAVAILABLE` so provider details and secrets
are not exposed.

To verify a configured local environment, sign in and request:

```text
GET http://localhost:3001/geocoding/search?q=b%C3%A3i%20sau
```

- `200` with `items: []` means MapTiler completed the search but found no matching place.
- `503` with internal `GEOCODING_PROVIDER_CONFIGURATION_INVALID` means the key is blank.
- `503` with internal `GEOCODING_PROVIDER_AUTH_FAILED` means MapTiler rejected the key or its
  restrictions.
- Timeout, network, malformed-response and upstream failures remain `503` but have distinct safe
  server diagnostics.

If the key is present but requests fail, verify its MapTiler product permissions, IP restrictions
and quota. Do not paste the key, a secret-bearing provider URL, or an authorization header into
logs or issue reports.
