# M3 Test Coverage Matrix

This matrix records the M3 audit completed with M3.10-M3.12. It separates the established
domain checks from the list and wizard coverage added in this batch.

| Requirement | Existing coverage before M3.10 | Added or verified for M3.10-M3.12 |
|---|---|---|
| State transitions, same-state behavior, archive rules, and reset to DRAFT | `flight-plan-state-transition.service.spec.ts` | API verifier confirms archived plans are excluded and analysis-input change resets `READY` to `DRAFT`. |
| Ownership and resource enumeration | M3 API verifier checks detail, update, archive, clone, and route access by another user | API verifier adds owner-scoped list behavior. |
| Schema, FK restriction, route version, and spatial route transaction | M3 migration, route validation, waypoint location, and domain schema tests | API verifier continues to validate version conflicts and rollback; no duplicate unit test added. |
| Route constraints and drone speed limits | Route validation, DTO, and speed-limit service tests | Wizard validates coordinate/range fields before API use and shows the selected drone's source and limit. |
| List filter, list data, clone, archive | Backend CRUD verifier covered clone/archive | List component test covers loading, filter state, empty/error/retry, clone pending, archive confirmation and mutation errors. API verifier adds validated server-side status/search filtering. |
| Wizard create/edit and route save | No web flight-plan UI existed | Wizard component test covers drone/battery reset, local-time field validation, route ordering, double-submit guard, route save payload, retry after route failure, and conflict reload. |
| Session/access UX | Auth provider and protected-route tests from M1 | Flight-plan error mapping covers expired session/API/network errors; protected `(app)` layout guards all flight-plan pages. |
| Browser E2E | No browser automation infrastructure is configured | Not added for this milestone by task constraint; component tests plus the Nest/MySQL runtime verifier are used. |

## Residual Coverage Boundary

Map interaction, route geometry, distance/time calculation, analysis, and reports are deliberately
outside M3. They are not asserted here because M4 and later own those requirements.
