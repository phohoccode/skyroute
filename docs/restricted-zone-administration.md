# Restricted Zone Administration (M12.5)

## Domain and lifecycle

Restricted Zone administration extends the M6 `restricted_zones` domain. A logical family is identified by `source_name + source_zone_id`; `source_version` identifies an immutable version in that family.

- `DRAFT`: Admin-only and editable. It is never selected by flight analysis.
- `ACTIVE`: Immutable and selected for new analyses only when `valid_from <= scheduledAt < valid_until` (or `valid_until` is null).
- `ARCHIVED`: Terminal, never hard-deleted, and excluded from new analyses.

Changing an `ACTIVE` or `ARCHIVED` version creates a new `DRAFT` row. Publishing or archiving does not modify prior geometry. Analysis findings retain the exact zone ID, source identity, version, geometry hash, and persisted evidence; opening an old report does not re-resolve the live zone dataset.

## Geometry contract

The API accepts GeoJSON `Polygon` and `MultiPolygon` only. Coordinates use SRID 4326 in `[longitude, latitude]` order. Persisted geometry is normalized to `MULTIPOLYGON SRID 4326` and validated by both the application validator and MySQL `ST_IsValid`; disagreement fails closed.

Validator policy `m12-v1` enforces:

- finite longitude `[-180, 180]` and latitude `[-90, 90]`;
- explicitly closed rings with at least three distinct vertices;
- non-zero area, no self-intersection, and valid contained/non-overlapping holes;
- at most 50 polygons, 200 rings, 10,000 vertices, six coordinate nesting levels, and 512 KiB serialized geometry;
- canonical precision/orientation and a deterministic SHA-256 geometry hash.

The summary stores type, SRID, bbox, centroid, area estimate, and polygon/ring/vertex counts. Area and overlap values are technical planning aids, not legal or safety guarantees. Altitude floor and ceiling are nullable meters; null means unbounded, and a provided floor cannot exceed the ceiling.

## Preview, import, and overlap policy

Preview endpoints perform validation and overlap checks without mutation or success audit records. Exact code/version duplicates block commit. Exact geometry and intersections with active zones are surfaced; non-identical overlaps are warnings rather than legal-policy decisions.

GeoJSON import accepts a raw Polygon/MultiPolygon, `Feature`, or `FeatureCollection`. The web client accepts `.geojson` or `.json` text with `application/geo+json`, `application/json`, or `text/plain`. The MVP transport parses the file client-side and submits JSON, with a 2 MiB/100-feature batch cap plus per-geometry limits. Unknown properties are ignored; only the documented allowlist is mapped.

Import flow is explicit: select file, preview, review feature results, then confirm. Commit re-runs validation and requires the exact preview SHA-256 hash. The batch is atomic, creates `DRAFT` rows only, and never auto-publishes.

## API and UI

Admin endpoints live under `/admin/restricted-zones` and provide list/detail, create/edit draft, compute-only preview, publish, archive, create-version, and import preview/commit. List responses contain geometry summaries but not full coordinates. Detail responses include safe GeoJSON for map rendering.

The UI routes are:

- `/admin/restricted-zones`: server-side filters/pagination, create, and GeoJSON import;
- `/admin/restricted-zones/:id`: map preview, draft editor, publish, version, and archive actions.

The map editor uses explicit pan, draw, and edit modes with draggable vertices, midpoint insertion, direct whole-component movement, bounded undo/redo, a keyboard-accessible coordinate inspector, and manual MultiPolygon creation. The toolbar exposes one context-sensitive draw action and treats vertex deletion as a selection-dependent action rather than a competing mode. Imported polygon holes are preserved and move with their outer ring, but their topology remains locked from mouse editing because the selected draw adapter does not safely mutate hole topology. Map completion never saves or publishes automatically.

## Audit and history

Create, edit, publish, version, archive, and import use audited transactions. Any audit insertion failure rolls the domain mutation back. Audit snapshots contain allowlisted metadata and geometry summary/hash only, never full GeoJSON coordinates. Import audit stores feature count, created IDs, hashes, and source preview hash.

The resolver continues to select only `ACTIVE`, non-archived versions for the mission's scheduled time and takes the highest applicable source version deterministically. Draft and archived rows are ignored for new analyses. Historical reports keep their original persisted zone evidence after later publish/archive operations.

## Verification limits

`pnpm verify:m12-restricted-zones` creates and removes an isolated MySQL database, runs all migrations, starts a Nest verifier API with real token/role guards, and checks spatial persistence, lifecycle, import, audit rollback, USER map consumption, shared analysis filtering, and cleanup. Migration ordering and pending state are checked separately by `pnpm --filter @skyroute/api migration:check`. Component tests mock unavailable map tiles; browser-level pointer drawing remains a manual browser check when no browser harness is available.
