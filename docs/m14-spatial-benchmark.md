# M14 Spatial Benchmark

## Method

Command: `pnpm benchmark:m14-spatial`.

The script creates a uniquely named temporary MySQL database, runs all migrations, verifies the spatial index, seeds deterministic datasets of 100, 1,000, and 10,000 `MULTIPOLYGON` rows, warms each query twice, measures eight iterations, writes a JSON report to the operating-system temp directory, and drops the database in `finally`.

The distribution combines a deterministic geographic grid with explicit boundary-touch, containment, Polygon-hole, MultiPolygon, archived, future-effective, and multiple-version families. Baseline uses exact `ST_Intersects`; optimized uses `MBRIntersects` followed by the same exact predicate. Both variants preserve ACTIVE, archived, effective-window, and latest-version resolution.

## Environment

- MySQL 8.4.10, InnoDB, local Windows development host.
- Node timing uses `performance.now()` around database round trips.
- `EXPLAIN` rows and selected keys are recorded for every scenario.

## Final 10,000-row sample

Times are p50/p95 milliseconds from verifier run 1 (four measured iterations in the verifier). The standalone eight-iteration benchmark produced comparable values.

| Scenario | Baseline p50/p95 | MBR + exact p50/p95 | Optimized key |
| --- | ---: | ---: | --- |
| No intersection | 1.09 / 1.34 | 0.96 / 1.16 | `idx_restricted_zones_geometry` |
| Boundary touch | 18.30 / 18.48 | 17.18 / 17.36 | `idx_restricted_zones_geometry` |
| Containment | 17.69 / 18.05 | 17.77 / 18.01 | `idx_restricted_zones_geometry` |
| Polygon hole | 17.65 / 17.80 | 17.59 / 17.79 | `idx_restricted_zones_geometry` |
| MultiPolygon second part | 17.38 / 17.57 | 17.35 / 17.81 | `idx_restricted_zones_geometry` |

MySQL 8.4 can use the spatial index for exact `ST_Intersects` as well as the explicit MBR form, so the local timing delta is intentionally reported as small. The production MBR envelope remains valuable because it makes the candidate access path explicit for segment proximity while retaining exact predicates.

## Correctness and gate

For every dataset and scenario, baseline and optimized IDs are identical. Additional assertions verify boundary touch, containment, exclusion of the hole polygon, intersection with the second MultiPolygon part, exclusion of archived and future zones, and exclusion of superseded versions. The verifier requires the spatial key at the largest dataset and uses a broad correctness/plan gate rather than a fragile micro-timing threshold.

The committed repository contains no benchmark dump. JSON artifacts and sample databases are temporary and are deleted after each run. Results describe this local environment only and are not a production throughput or safety guarantee.
