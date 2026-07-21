# M7 Weather Test Coverage

| M7 task | Automated coverage | Main assertions |
| --- | --- | --- |
| M7.1-M7.2 | `open-meteo-weather.provider.spec.ts`, `verify:m7-provider` | Single allowlisted server-side provider, UTC metric request, deterministic hourly selection and safe typed provider errors. |
| M7.3 | `weather-sampling.service.spec.ts`, `verify:m7-sampling-cache` | Home/route sampling, immutable analysis inputs and bounded representative samples. |
| M7.4 | `weather-cache.service.spec.ts`, `verify:m7-sampling-cache` | Versioned cache key, no credentials or owner identity, cache reuse, corruption repair and stale fallback. |
| M7.5 | `weather-analysis-schema.spec.ts`, `verify:m7-sampling-cache` | InnoDB immutable weather snapshots, source timestamps and provider metadata. |
| M7.6 | `weather-evaluation.service.spec.ts` | Sustained-wind and gust blockers use the immutable effective wind limit. |
| M7.7 | `open-meteo-weather.provider.spec.ts`, `weather-confidence.service.spec.ts`, `verify:m7-provider` | Timeout, malformed upstream data, safe failure handling, stale status and missing fields. |
| M7.8 | `weather-confidence.service.spec.ts` | Deterministic confidence reduction for partial, stale and missing weather data. |
| M7.9 | `weather-format.spec.ts`, `weather-results.spec.tsx`, `route-map.spec.tsx` | Safe cards, direction text, freshness/timestamps, source attribution, refresh state and map marker selection without map recreation. |
| M7.10 | All rows above; `pnpm verify:m7-complete` | Cache, stale data, timeout, missing data and wind blockers are covered by unit and local-fixture verification. |

`verify:m7-provider` uses a local HTTP fixture and never calls the public Internet.
`verify:m7-sampling-cache` and `verify:m7-complete` require local MySQL and Redis. They do
not reset Docker volumes or create persistent domain data.
