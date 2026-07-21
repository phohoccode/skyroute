# M9 Battery Prediction Test Coverage

This matrix records the MVP battery coverage for M9. It covers the versioned formula, persisted analysis output, the Battery Timeline UI, and its map interaction. Battery values are always produced by the API; frontend tests only verify presentation and interaction of the API contract.

| M9 task | Coverage | Automated evidence |
| --- | --- | --- |
| M9.1 Formula/config version | Immutable formula, factor config, reserve/config validation | `apps/api/test/battery-estimation.service.spec.ts`, `pnpm verify:m9-formula` |
| M9.2 Usable capacity/base consumption | Nominal basis, battery health, missing nominal time | `apps/api/test/battery-estimation.service.spec.ts` |
| M9.3 Factors | Payload, climb, sustained wind/gust, temperature, partial/stale weather | `apps/api/test/battery-estimation.service.spec.ts`, `pnpm verify:m9-formula` |
| M9.4 Scenario range | Ordered lower/expected/upper scenarios and deterministic output | `apps/api/test/battery-estimation.service.spec.ts`, `pnpm verify:m9-formula` |
| M9.5 Timeline | Waypoint/hover/Return Home timeline persistence and API output | `apps/api/scripts/verify-m5-foundation.ts` through `pnpm verify:m9-analysis` |
| M9.6 Reserve | Default and configured reserve, final expected/upper margins, breach keys | `apps/api/test/battery-estimation.service.spec.ts`, `pnpm verify:m9-analysis` |
| M9.7 Blockers | Upper-capacity and Return Home reserve blockers with timeline location | `apps/api/test/battery-estimation.service.spec.ts`, `pnpm verify:m9-analysis` |
| M9.8 Factors/confidence | Confidence components/reasons/version and non-guarantee wording | `apps/api/test/battery-estimation.service.spec.ts`, `apps/web/test/battery-results.spec.tsx` |
| M9.9 Battery Timeline | SVG series, negative/over-100 display, reserve line, table, keyboard selection, retry/loading/outdated/previous states, MapLibre focus without recreation | `apps/web/test/battery-results.spec.tsx`, `apps/web/test/route-map.spec.tsx` |
| M9.10 Regression matrix | Normal, low health, strong wind, missing/partial weather, insufficient capacity, runtime persistence and endpoint contract | `apps/api/test/battery-estimation.service.spec.ts`, `pnpm verify:m9-formula`, `pnpm verify:m9-analysis`, `pnpm verify:m9-complete` |

## Runtime fixture coverage

`pnpm verify:m9-complete` runs entirely against local MySQL, Redis, BullMQ, NestJS, and local weather/elevation fixtures. It does not require Internet access. The verifier creates an isolated temporary database and removes it during cleanup. It asserts persisted Battery estimate/timeline output, ownership of `GET /analyses/:id/battery`, route-version behavior, and the analysis lifecycle.

## Regression scope

The complete validation run also executes the existing M3 through M8 verifiers and all API/web unit suites. No M10 Safety Rule Engine behavior is included in this matrix.
