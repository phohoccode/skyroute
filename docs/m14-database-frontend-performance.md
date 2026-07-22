# M14 Database and Frontend Performance

## Scope

This document records the M14.5 and M14.7 audit and implementation. It does not cover provider/queue retry, accessibility, responsive-planner review, observability, or health/readiness work.

## Query and index inventory

| Table | Existing relevant indexes before M14.5 | Query use and assessment |
| --- | --- | --- |
| `users` | primary `id`; unique `email`; `status` | Admin search uses `%term%`, so the email index does not optimize arbitrary contains search. Status remains useful for lifecycle filters. |
| `user_drones` | `owner_id`; `drone_model_id`; `archived_at`; owner/status composites from lifecycle migrations | Owner inventory is bounded in MVP and already owner-scoped. No duplicate index added. |
| `batteries` | `user_drone_id`; `archived_at`; lifecycle indexes | Access is through owned drone and status. No additional owner column exists and no speculative index was added. |
| `flight_plans` | `owner_id,status`; `user_drone_id`; `battery_id`; `scheduled_at`; `archived_at` | The old owner/status index did not cover archived exclusion, scheduled ordering, or deterministic ID ordering. It is replaced by the two M14 composites below. |
| `waypoints` | unique `flight_plan_id,order` | Covers route completeness aggregation and ordered route loading. No duplicate FK index added. |
| `flight_analyses` and analysis outputs | plan/status/created, queue lifecycle, and relation indexes from M5-M10 | Existing indexes cover latest analysis, worker lifecycle, and report relations. No new analysis index was justified by an M14 query. |
| `flight_logs` | `owner_id,created_at`; plan; analysis; source/quality; archived | Owner list filters and plan relation needed deterministic composites. Three M14 indexes were added. |
| `flight_log_source_files` | owner/storage; flight log; scan/created; SHA-256 | Cleanup reads `scan_status,scan_completed_at`; M14 adds that exact access path. No duplicate hash index was added. |
| `restricted_zones` | status/effective; geometry hash; family/version; updated; `SPATIAL geometry` | Geometry is already `MULTIPOLYGON NOT NULL SRID 4326` and already had one spatial index. A duplicate spatial index was intentionally rejected. |
| `safety_rule_sets` | lifecycle/effective/version/updated indexes | Admin list is paginated and existing lifecycle indexes cover its filters. Full config remains a detail concern. |
| `audit_logs` | actor/action/entity/request/time composites | M12 already introduced the server pagination and filter indexes. No duplicate indexes added. |
| `drone_models` | lifecycle, manufacturer/model/version and updated indexes | Existing indexes are retained. M14 adds an ID tie-breaker to list ordering, not another index. |

Search remains contains-based where existing UX requires it. A B-tree is not claimed to optimize `LIKE '%term%'`; FULLTEXT was not introduced because its matching semantics are outside this task.

## New composite indexes

Migration `1784549000000-AddPerformanceIndexes.ts` adds:

| Index | Columns | Query |
| --- | --- | --- |
| `idx_flight_plans_owner_archived_scheduled_id` | `owner_id, archived_at, scheduled_at, id` | Owner list and upcoming plans without a status filter. |
| `idx_flight_plans_owner_status_archived_scheduled_id` | `owner_id, status, archived_at, scheduled_at, id` | Owner/status list with archived exclusion and stable scheduled ordering. |
| `idx_flight_logs_owner_archived_created_id` | `owner_id, archived_at, created_at, id` | Default owner log list. |
| `idx_flight_logs_owner_quality_created_id` | `owner_id, quality_status, created_at, id` | Quality-filtered owner log list. |
| `idx_flight_logs_owner_plan_created_id` | `owner_id, flight_plan_id, created_at, id` | Owner/plan history. |
| `idx_flight_log_source_files_scan_completed_id` | `scan_status, scan_completed_at, id` | Deterministic quarantine/scan cleanup eligibility. |

The migration creates a replacement owner-prefix index before dropping `idx_flight_plans_owner_id_status`, because MySQL uses that left prefix to support the owner foreign key. `down()` restores the old index before removing the replacement indexes. Existing single-column indexes are retained until production workload evidence justifies removal.

Local MySQL 8.4.10 `EXPLAIN` selected the new owner/status composite for status-filtered scheduled queries. For the no-status query the cost-based planner may select either new owner-prefix composite at small sample sizes; the verifier accepts those two indexed access paths and rejects a full table path.

## Spatial query

The existing spatial schema was already correct and was not duplicated:

- InnoDB `MULTIPOLYGON NOT NULL SRID 4326`.
- `idx_restricted_zones_geometry` with index type `SPATIAL`.
- longitude/latitude axis order explicitly supplied to `ST_GeomFromText`.

The production query now creates a conservative segment envelope expanded by the warning distance and applies:

```sql
MBRIntersects(zone.geometry, candidate_envelope)
```

before the existing exact `ST_Intersects`, `ST_Distance`, lifecycle, effective-window, and latest-family-version logic. The envelope falls back to the full longitude range when an antimeridian crossing cannot be represented as one narrow rectangle. MBR matching is never used as the final geometry result.

## Server-side lists

Flight Plans was the remaining unbounded high-volume workspace list. Its contract is now `{items,page,pageSize,total}` with default 20, maximum 100, owner from the authenticated principal, archived exclusion in both data/count queries, optional typed status/search filters, and stable `scheduled_at ASC, id ASC` ordering. Route completeness is one grouped Waypoint query for the current page instead of one query per plan.

The UI sends explicit page/page-size/filter values, debounces search, resets page on filter/search changes, keeps previous page structure during background fetching, and prevents conflicting pagination actions. Flight Log create/upload selectors request a bounded 100-plan reference page rather than an unbounded list.

The following were already server paginated and remain so: Flight Logs, Admin Users, Drone Models, Restricted Zones, Safety Rules, and Audit Logs. Admin Users and Drone Models now include ID tie-breakers. Dashboard recent collections are explicitly bounded. Personal drone/battery inventories remain bounded MVP reference inventories; changing those contracts was not justified by observed volume.

## Map and chart boundaries

`RouteMap` is loaded through Next `dynamic` with `ssr: false`. Restricted Zone keeps its coordinate editor static and lazy-loads only the map canvas, so chunk or tile failure cannot remove coordinate editing. Both boundaries reserve the final map height, expose accessible loading text, contain import errors, and offer one explicit reload action. Map instances and listeners continue to be removed on unmount.

MapLibre CSS remains global because the App Router global stylesheet is the supported import point; MapLibre JavaScript remains split. There is no chart library: battery and terrain visualizations are lightweight application SVG with textual/tabular equivalents, so no chart package or artificial dynamic boundary was added.

Production route observations (uncompressed first-load JS reported by Next diagnostics):

| Route | Before | After |
| --- | ---: | ---: |
| `/flight-plans/new` and `/flight-plans/[id]` | 1,089,405 B | 1,075,170 B |
| `/admin/restricted-zones` | 1,014,415 B | 1,016,136 B |
| `/admin/restricted-zones/[id]` | 1,008,163 B | 1,009,884 B |
| `/` | not retained | 632,839 B |
| `/dashboard` | not retained | 665,896 B |
| `/flight-plans` | not retained | 673,376 B |

MapLibre itself is a separate 1,032,125-byte emitted chunk and is absent from unrelated route first-load chunks. The small Restricted Zone increase is boundary/fallback code; MapLibre was already internally imported at runtime, so this task improves component isolation and failure behavior rather than claiming a large additional library reduction.

## Operational notes

Adding indexes takes metadata and index-build locks according to current MySQL/InnoDB behavior and table size. The migration does not claim online/no-lock DDL. Run it during a controlled deployment window and inspect live query plans after statistics refresh. Local timing is comparative evidence, not a production latency guarantee.
