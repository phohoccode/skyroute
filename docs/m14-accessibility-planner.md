# M14 Accessibility and Flight Planner

## Scope

This audit covers M14.8 and M14.9 only. It preserves the existing API contracts, route ownership, wizard persistence, explicit final-submit boundary, analysis behavior, and application shell architecture.

## Accessibility baseline

- Auth, Drone, Battery, Flight Plan, Flight Log, Admin Drone Model, Restricted Zone, and Safety Rule controls have visible or programmatic labels. Validation errors use `aria-invalid` and `aria-describedby`; units remain part of the visible label.
- Long Drone, Battery, Flight Log, Drone Model, and Flight Plan forms provide an announced validation summary. React Hook Form keeps focus on the first invalid control; the Flight Plan wizard resolves the owning step before focusing it.
- Modal navigation and Admin dialogs focus an initial action, contain keyboard focus, close with Escape, and restore the trigger. No positive `tabIndex` is used.
- Navigation, form actions, waypoint actions, map actions, pagination, tabs, and icon controls use a minimum 44 px target in the audited shared paths.
- Status badges and planner findings include status text. Restricted-zone map meaning uses labeled dashed/dotted patterns and text, rather than color alone.
- Waypoint add, coordinate edit, delete, and reorder are available with native buttons and inputs. Dragging the map marker is optional, not the only editing mechanism.

## Planner responsive behavior

- The shared viewport shell remains the only page scroll boundary. Planner columns use `min-w-0`; tablet/mobile switches to labeled Map, Waypoints, and Route calculation tabs.
- The map/loading/error surfaces use the same clamped height. A failed MapLibre chunk leaves coordinate editing available and retries without reloading or discarding form state.
- Mobile can select Drone and Battery, edit schedule/reserve, add/edit/delete/reorder route points, save explicitly, open findings/calculation, retry failures, and view the report.
- Report provider freshness uses cards below the `md` breakpoint and a semantic table above it. It does not create a mobile horizontal table scroller.

## Preserved regressions

- Step 2 Continue remains `type="button"` outside the final form and cannot create a plan.
- Battery selection survives step navigation, hydration, and a valid query refetch.
- Only the named final Create/Save submitter runs persistence; duplicate form submission remains locked.
- Route fields and selection survive view changes. Resize/layout updates do not reset form values or recreate query state.
- Dirty-route navigation and latest-version reload continue to require explicit confirmation.

## Verification and limitations

Run `pnpm verify:m14-accessibility-planner`. It builds both applications, runs the focused frontend regression suite, performs static accessibility checks, starts a production Next server on a random local port, smokes login/dashboard/new/edit/report routes, and always stops the process and removes its isolated `.next-m14-accessibility` output in `finally`. The normal Next output remains `.next`.

The repository has no browser automation dependency, and M14 does not add one. The verifier therefore cannot claim visual focus-ring, physical touch, MapLibre WebGL, screen-reader, or real viewport interaction coverage. Before release, manually check Chrome at 1440x900, 1024x768, 768x1024, 390x844, and 320x568 with keyboard-only navigation, browser zoom at 200%, reduced motion, and the production map style.
