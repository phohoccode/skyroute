# Place search and geocoding

SkyRoute Route Editor uses a server-side MapTiler Geocoding adapter. The browser calls the
authenticated `GET /geocoding/search` endpoint and never receives the MapTiler API key, provider
ranking metadata or a raw provider response. Suggestions are provider-based and are not an
authoritative or complete Vietnamese address/POI registry.

## Search lifecycle

The Web app waits for at least three characters, debounces input for 300 ms and uses TanStack Query
cancellation, short-lived query caching, no focus refetch and no polling. Proximity is captured when
the dialog opens so map movement cannot change the query key or create a request storm mid-search.
The result list remains bounded to six items and scrolls inside the dialog on narrow viewports.

Selecting a result creates only a neutral preview marker. It does not change React Hook Form state,
route GeoJSON, draft state or analysis input. Explicit confirmation calls the existing waypoint
command boundary, which applies the same altitude, speed and hover defaults as map/manual entry.

## API and provider policy

`GET /geocoding/search` accepts `q`, `limit`, optional two-letter `country`, and optional `lat/lng`
proximity. Zod bounds query length, public result count and coordinates, rejects control characters,
and requires both proximity coordinates together. The endpoint is authenticated and uses the
existing Redis-backed security rate limiter per user.

The normal Web flow is Vietnam-first:

- default country is `vn`; no automatic unscoped/global fallback is performed;
- `language=vi,en` keeps Vietnamese first while retaining provider English labels when available;
- no viewport `bbox` is sent, so a map positioned in one city cannot exclude another city;
- an explicit ISO-2 `country` query remains an API opt-out for a caller that intentionally searches
  another country; the current Web UI does not expose that option;
- provider candidate limit is 10, while the public/mobile result limit remains at most 8 and the
  current Web client requests 6.

The provider adapter enforces a finite timeout, response size/content-type/schema validation and
safe error mapping. `autocomplete=true` remains enabled because this is an interactive search.

## Strict and fuzzy strategy

Each debounced search starts with exactly one strict provider request using `fuzzyMatch=false`.
SkyRoute normalizes, deduplicates and ranks those candidates. A second request is allowed only when
the strict result is empty, the top score is below the centralized quality threshold, or a small
result set also has insufficient top quality. The fallback uses `fuzzyMatch=true`, the same country
scope and no provider proximity. For a comma-separated query it searches the leading place/address
segment; a small generic intent set applies `types=poi` or `types=address` where appropriate. It does
not contain named-POI exceptions. Provider failures never trigger fallback.

This keeps exact Vietnamese searches precise while supporting light typos such as
`lang chu tich ho chi mih` without sending two requests for every input.

## Vietnamese normalization and ranking

Normalization is comparison-only. Display names remain exactly as mapped from provider data. The
normalizer applies Unicode decomposition, lowercase, whitespace/punctuation folding, accent
removal, `đ -> d`, and the safe `TP.HCM`/`TPHCM`/`TP Hồ Chí Minh` alias.

Ranking is deterministic and bounded to at most 10 candidates. It combines normalized name match,
query-token coverage, structured district/locality/region match, feature type and MapTiler
relevance. For generic queries such as `công viên`, a small distance contribution can use the map
center captured at dialog open. Specific place/address queries omit provider proximity and do not
receive a local-distance score, so explicit name and administrative context dominate.

Provider order is retained as a deterministic tie-break after score and provider relevance. Results
are deduplicated first by provider ID, then only when normalized presentation and near-identical
coordinates both match. Different places are not merged merely because they are nearby. Internal
score components, provider position and provider relevance are never serialized in the public DTO.

## Result contract

Each item contains only:

- `id`, `name`, `displayName`, `type`;
- `longitude`, `latitude`;
- nullable `district`, `locality`, `region`, `country`.

The UI shows the structured administrative context under the result name and preserves MapTiler and
OpenStreetMap attribution links.

## Error semantics

- Provider success with no match: HTTP `200`, `items: []`.
- Missing/invalid provider configuration, authentication rejection, provider rate limit, timeout,
  network failure, malformed response or upstream failure: canonical `GEOCODING_UNAVAILABLE`
  response; details remain only in safe structured logs.
- SkyRoute endpoint rate limit: canonical `GEOCODING_RATE_LIMITED` response with retry guidance.
- Browser offline: a separate Vietnamese offline message.

The API key, authorization header, raw provider URL, query and precise proximity coordinates are not
written to geocoding logs.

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

`GEOCODING_API_KEY` must never use a `NEXT_PUBLIC_*` name. Restart the API after changing these
values because provider configuration is loaded at NestJS startup.

## Diagnostics and troubleshooting

Startup diagnostics contain only provider name, sanitized hostname/base path, timeout and
`configured: true|false`. Request failure logs contain duration, safe status/network code and
failure class. They do not contain the query, coordinates, API key or a secret-bearing URL.

To verify a configured local environment, sign in and request a bounded query through the SkyRoute
API. A live check should use only a small representative set and must never print the key. If the key
is unavailable, unit/integration fixtures remain the source of ranking and error-semantic evidence.

MapTiler plan quotas and current Geocoding terms must be reviewed for production traffic. SkyRoute
does not add a second provider, AI/LLM ranking, an offline gazetteer, Redis cache or BullMQ job for
this synchronous interaction.

## Validation evidence (2026-08-14)

- `pnpm format:check` and `pnpm typecheck`: pass.
- Geocoding-scoped ESLint with zero allowed warnings: pass. Repository-wide lint remains blocked by
  three pre-existing unused-symbol warnings in the Flight Plan Template save button.
- API tests: 135 files and 651 tests pass; focused geocoding tests: 5 files and 41 tests pass.
- Focused Web route search tests: 2 files and 41 tests pass. The full Web suite has 648 of 650 tests
  passing; its two failures are outside geocoding (the pre-existing Template Save assertion and an
  unstaged Status Badge styling change).
- API production build passes. Web production build passes with an isolated Next.js output
  directory because the development server owns `.next`; the isolated directory is removed after
  validation.
- The live MapTiler verifier keeps every search to at most two provider calls. The motivating query
  `Lăng Chủ tịch Hồ Chí Minh, Ba Đình, Hà Nội` returns the mausoleum first. `Ba Đình Hà Nội`,
  `Chợ Bến Thành`, `cho ben thanh`, and `Hồ Hoàn Kiếm` also return the intended result first.
- The real Chrome MapLibre flow passes search, preview, explicit confirmation, save, and reload with
  two geocoding requests and no map remount. In-app manual browser QA was unavailable in this run.

Known provider-quality limitations remain: MapTiler can return coordinate-distinct entries with the
same POI label, and `Long Hải Bà Rịa Vũng Tàu` currently favors broader province results. SkyRoute
does not merge coordinate-distinct places or add named-place exceptions to hide those limitations.
