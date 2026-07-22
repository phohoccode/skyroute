# M14 Performance Test Coverage

| Area | Contract | Automated coverage |
| --- | --- | --- |
| Migration | Fresh up; no pending migration; expected columns/order; unique spatial index | `verify:m14-performance` temporary database and `INFORMATION_SCHEMA.STATISTICS` |
| Migration revert | Restore old FK-supporting owner/status index before removing replacements; rerun succeeds | `verify:m14-performance` undo/rerun |
| Flight Plan query | Owner/status/archived/scheduled range uses M14 composite | `verify:m14-performance` representative `EXPLAIN` |
| Flight Plan pagination | Bounded page, total, empty page, stable IDs, status filter, USER A/B isolation | `verify:m14-performance`; `flight-plan-list-page.spec.tsx` |
| Route completeness | One grouped page query; no full Waypoint payload | Flight Plans service implementation plus API/web typecheck and regressions |
| Flight Log indexes | Owner/archived, owner/quality, owner/plan, scan cleanup index inventory | `verify:m14-performance` index assertions |
| Spatial schema | `MULTIPOLYGON NOT NULL SRID 4326`; one spatial index | migrations plus `verify:m14-performance` |
| Spatial prefilter | Conservative warning-distance envelope and antimeridian fallback | `restricted-zone-spatial-prefilter.spec.ts` |
| Spatial correctness | none, boundary, containment, hole, MultiPolygon, lifecycle, effective time, latest version | `benchmark:m14-spatial`; `verify:m14-performance` |
| Spatial planner/timing | spatial key, rows estimate, p50/p95 at 100/1k/10k | benchmark JSON and verifier |
| Map dynamic boundary | stable loading heights, import error containment/reload, source boundaries | `map-lazy-boundaries.spec.tsx` |
| Restricted Zone fallback | Coordinate editor stays outside dynamic map canvas | source-boundary test and production smoke |
| Bundle | MapLibre absent from `/`, Dashboard, Flight Plan list, and Flight Log list first-load chunks; dynamic library chunk emitted | `verify:m14-performance` production manifest/chunk scan |
| Client secret regression | Production static/server assets contain no configured secret canaries | `scanM14ClientBuild` called by performance verifier and `verify:m14-client-bundle` |
| Next runtime | Landing, protected workspace/map, and Admin map routes answer in production mode | `verify:m14-performance` Next start smoke |
| Existing large lists | Flight Logs and Admin Users/Models/Restricted Zones/Safety Rules/Audit remain server paginated | Existing M11/M12/M13 tests and verifiers |
| Bounded collections | Dashboard recent data and form reference selectors have explicit limits | Dashboard verifier and M14 source/API review |

No test uses `.skip` or `.only`. Full regression commands are recorded in the completion report rather than duplicated here.
