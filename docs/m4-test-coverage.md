# M4 Test Coverage Matrix

This matrix records the M4.13 audit. It distinguishes behavior already covered by M4.1-M4.12
from targeted verification added for the milestone completion test task.

| Task | Acceptance behavior | Existing coverage | M4.13 addition | Final status |
|---|---|---|---|---|
| M4.1 | MapLibre lazy load, error fallback, and stable map lifecycle | `route-map.spec.tsx` | Retained as the map lifecycle regression test. | Covered |
| M4.2 | Home/waypoint labels, route order, and longitude-latitude GeoJSON | `route-geojson.spec.ts`, `route-map.spec.tsx` | Added multi-waypoint outbound geometry checks. | Covered |
| M4.3 | Add, drag, edit, delete, reorder, client identity, and focus | `route-editor.spec.tsx`, wizard tests | Runtime clone flow now saves edit/reorder/delete transitions and verifies the persisted line. | Covered |
| M4.4 | Altitude, speed, hover, and speed-limit validation | DTO, route editor, and wizard tests | Calculation cases cover malformed legacy speed and zero hover. | Covered |
| M4.5 | Unsaved, saving, retry, conflict, and stale state | `flight-plan-wizard.spec.tsx`, calculation panel tests | Retained; no duplicate test needed. | Covered |
| M4.6 | Responsive planner/drawer structure without fake analysis data | route editor and calculation panel tests | Retained; component tests cover the accessible panel contract. | Covered |
| M4.7 | Drawer/tab state, focus, live announcement, accessible controls | `route-editor.spec.tsx` | Retained; no duplicate test needed. | Covered |
| M4.8 | Ordered outbound `LINESTRING SRID 4326`, draft null, atomic replacement/clone | geometry unit tests, migration tests, `verify:m3.4`, `verify:m4` | MySQL schema/SRID/axis probe and clone edit/reorder/delete line assertions. | Covered |
| M4.9 | Geodesic distance in metres and MySQL spatial tolerance | calculation unit tests and `verify:m4` | Table-driven precision, zero, antimeridian, and multi-segment assertions. | Covered |
| M4.10 | Destination speed, final-waypoint return speed, hover, return, reserve contract | calculation unit tests | Table-driven timeline/KPI assertions including zero return and malformed speed. | Covered |
| M4.11 | Versioned route-calculation API, KPI/timeline, stale UI | calculation panel, API runtime verifier | Runtime route mutation and calculation version assertions. | Covered |
| M4.12 | Invalid/zero speed, invalid coordinates, zero-length and self-intersection diagnostics | DTO/route calculation tests and API verifier | Explicit non-intersection, adjacent, overlapping, and diagnostic-only cases. | Covered |

## Runtime Boundary

The repository has no browser automation controller. M4 uses Vitest component integration tests plus
temporary-MySQL Nest runtime verifiers instead of Playwright or Cypress. Pixel-level MapLibre/WebGL
rendering is therefore outside this task; the map lifecycle, GeoJSON, fallback, and editor callbacks
are covered by component tests.
