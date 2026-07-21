# M7 Weather Provider Foundation

## Scope

M7 provides the backend weather provider contract, the single MVP adapter,
analysis-time sampling, Redis cache, immutable persisted weather snapshots, weather
findings and an analysis-scoped planner presentation. It does not produce a Safety
Score or operational flight approval.

## Provider selection

`WeatherProviderRegistry` selects exactly one configured provider:

```env
WEATHER_PROVIDER=OPEN_METEO
WEATHER_API_BASE_URL=https://api.open-meteo.com/v1/forecast
WEATHER_REQUEST_TIMEOUT_MS=5000
```

The base URL is validated as an HTTP(S) URL with no credentials or query parameters.
Production requires HTTPS. `OPEN_METEO` has no API key. No provider configuration is
available to the browser, and callers cannot supply a provider URL.

## Normalized contract

`NormalizedWeatherSnapshot` is immutable and contains:

- UTC `targetForecastAt`, selected `forecastAt`, `fetchedAt`, and selection offset;
- requested and representative coordinates;
- wind in m/s and direction in degrees;
- precipitation in mm and probability as percent;
- temperature and apparent temperature in Celsius;
- visibility in metres, pressure in hPa, humidity/cloud cover as percent; and
- safe WMO weather code/category metadata when supplied by the provider.

Missing values are `null`, not zero. The provider asks Open-Meteo for UTC metric hourly
data and rejects source units that conflict with that contract. It supports forecast
targets no more than 384 hours ahead, and rejects past or
unavailable targets. It chooses the nearest hourly record after sorting timestamps;
ties and duplicate timestamps use the earliest source record deterministically.

The adapter initially returns `expiresAt: null`; M7.4 applies the cache freshness policy
before a normalized snapshot is persisted. The adapter never silently replaces a
requested target with current conditions.

## Analysis sampling and persistence

The analysis worker collects weather after restricted-zone analysis and before
finalization. It uses only the immutable `FlightAnalysis.inputSnapshot`; it never reads
the current flight-plan route, browser location, or client-supplied weather points.

`weather-sampling-mvp-v1` is deterministic. It always selects the Home Point at mission
start, selects waypoint arrivals, and selects the midpoint of route segments at least
2 km long, including a meaningful return leg. Coordinates are normalized to four
decimal places (about 11 m latitude resolution) before deduplication. The technical
ceiling is configured centrally and is not a weather, legal, or flight-safety limit:

```env
WEATHER_MAX_SAMPLE_POINTS=6
WEATHER_FETCH_CONCURRENCY=2
WEATHER_CACHE_TTL_SECONDS=900
```

Home uses `scheduledAt`; waypoint and segment samples use `scheduledAt +` the immutable
timeline elapsed time. Waypoint samples use arrival time, so hover time is not counted
twice. Targets outside the provider's 16-day horizon are rejected by the provider and
the analysis fails without replacing the request with current weather. More nuanced
partial-result/retry policy remains M7.7.

Each successful acquisition writes one `analysis_weather_snapshots` row per deterministic
sample key and one `analysis_provider_snapshots` summary with provider type `WEATHER`.
The table stores requested location, sample identity, `targetAt`, selected hourly
`forecastAt`, original `fetchedAt`, policy-derived `expiresAt`, provider name/version,
cache-hit status, normalized payload, and quality inputs. The provider summary stores
sample/cache counts, forecast range, attribution, source and normalized-schema versions,
and the sampling strategy. These writes share one transaction; a failure rolls back all
weather output for that attempt. The `(flight_analysis_id, sample_key)` unique constraint
prevents duplicate retry output. Persisted snapshots are historical input and are not
mutated when a cache entry subsequently expires.

## Redis cache

The cache key is deterministic and centralized:

```text
weather:m7-weather-cache-v1:{provider}:{adapter-version}:{lat-4dp}:{lon-4dp}:{utc-hour}
```

It contains no analysis, owner, credential, token, raw URL, or secret. The UTC hour
matches the provider's hourly selection contract. Values are versioned JSON containing a
normalized snapshot and cache creation time. Cache reads validate schema version, timestamps,
coordinates, and essential numeric ranges; corrupt or old values are deleted as misses.
The configured 15-minute default TTL is a technical freshness policy, not a provider
guarantee and not a safety claim. Cached `fetchedAt` remains the original provider-fetch
time; `cacheRetrievedAt` is retained only in weather quality metadata.

An in-process single-flight map coalesces concurrent misses for one API process. It does
not coordinate separate API/worker processes; a distributed Redis lock is deliberately
deferred rather than introducing an unbounded locking scheme. Redis connection/read/write
failure is logged without credentials or payloads and falls back to a provider call; no
provider error is negative-cached.

## Error handling

The public error taxonomy uses safe messages and typed codes for unavailable, timeout,
rate limit, forecast time/range, malformed response, and invalid configuration errors.
Raw responses, URLs, credentials, and error bodies are never logged or included in the
normalized result. Network and server outages are retryable; retry policy itself is
deferred to M7.7.

## M7.6-M7.8 policy

Weather collection records every deterministic sample as `SUCCESS`, `FAILED`,
`STALE_FALLBACK`, `UNSUPPORTED`, or `MISSING_FIELDS`. Safe failure codes and provider
coverage are retained without raw upstream errors. A provider outage may use a validated stale
entry only within `WEATHER_MAX_STALE_AGE_SECONDS`; stale data remains explicitly stale.
The analysis requires a usable Home sample and the configured
`WEATHER_MIN_SAMPLE_COVERAGE_RATIO`, otherwise partial metadata is persisted and the analysis
fails with a safe coverage error. BullMQ provides bounded job retries; individual samples do not
retry indefinitely.

`weather-rules-mvp-v1` evaluates sustained wind and gusts against the immutable effective
`maxWindSpeedMps`. The MVP has no distinct gust, rain, temperature or visibility drone limits:
gust uses the effective wind limit, while precipitation and low visibility are advisory warnings.
Temperature is retained but not compared to an invented tolerance. Missing, stale and partial
results create data-quality findings. This is not a Safety Score and it does not change READY
eligibility.

`weather-confidence-mvp-v1` persists a deterministic score (0-100), level
`HIGH`/`MEDIUM`/`LOW`/`UNAVAILABLE`, and reason codes. It accounts for Home availability,
coverage, stale fallback, missing fields, forecast lead, and forecast-time offset.

`GET /analyses/:id/weather` is an owner-scoped, payload-free read contract. It returns
only persisted analysis output: sample values, timestamps, freshness, coverage,
confidence reasons, weather findings and server-derived refresh eligibility. It does
not return an upstream request URL, raw response or credentials.
`POST /analyses/:id/weather/refresh` accepts no client cache flag: it creates a new immutable
attempt from an unchanged completed analysis and uses a server-controlled cache bypass. Older
analysis rows and weather snapshots are never mutated.

## Attribution

The adapter records the Open-Meteo source URL, license URL, and attribution requirement.
When weather data is displayed in a later task, the UI must provide the attribution
required by the [Open-Meteo license](https://open-meteo.com/en/license). Weather data is
forecast input only and is not a flight-safety guarantee.

## Planner presentation

The existing route planner renders weather cards only after an analysis reaches a terminal
state. TanStack Query keys weather data by analysis ID and does not call Open-Meteo from the
browser or calculate findings/confidence client-side. Refresh calls only the server refresh
endpoint when the server response marks it eligible; it creates a new analysis attempt. The
previous result remains visibly separate while that attempt runs, and route edits remain
unsaved client state.

Home and ordered route cards display snapshot wind, gust, wind direction, precipitation,
temperature, visibility, target/forecast/fetch/expiry timestamps, stale age and safe sample
failure state. MapLibre reuses the existing map instance for selectable weather markers. The
wind arrow is accompanied by text; Open-Meteo directions are stated as the direction wind
comes from. The UI shows data-source attribution, provider freshness, coverage and a clear
forecast limitation. It never turns missing values into zero or exposes an upstream failure
code to the operator.

## Verification

Run `pnpm verify:m7-provider` to execute the adapter against a local HTTP fixture. It
checks the real Open-Meteo request shape, normalized success output, rate-limit and
malformed-response handling, timeout cleanup, and absence of secret-like query
parameters. It does not make an Internet request. `pnpm verify:m7-sampling-cache` adds
the MySQL, Redis, BullMQ, cache, and immutable-persistence integration verification.
`pnpm verify:m7-complete` runs both local-fixture verifiers and the weather wind-blocker
test. The integration verifier requires the local MySQL and Redis services; it cleans its
temporary Redis entries and fixture server on completion.
