# M13 Landing and Responsive UI

## Landing page

The public `/` route is a Server Component. Only `LandingActions` is a Client Component because it
reads authentication state. While session restoration is in progress it reserves the CTA area and
does not flash anonymous or authenticated actions.

The page describes the implemented MVP: drone and battery setup, route planning, analysis inputs,
explainable safety findings, reports, and Flight Log comparison. It deliberately does not claim
real-time operation, autopilot control, regulatory approval, or guaranteed safety. The reusable
`OperationalDisclaimer` states operator responsibility, data limitations, and the conditional
meaning of READY.

The hero uses `public/images/skyroute-hero-aerial.png`, a generated raster asset showing the product
domain without presenting a route, approval, or live-flight state.

## Loading behavior

`loading-skeletons.tsx` provides a small set of shared primitives for collection, detail, dashboard,
and map-bearing detail layouts. Skeleton geometry follows the corresponding loaded UI, reserves map
height, has one status announcement, contains no focusable controls, and disables animation under
`prefers-reduced-motion`.

Query pages render skeletons only while no initial data exists. Background refetch uses the existing
content and local refresh indicator, so a refetch does not replace useful data with a full skeleton.
Route-group loading files were not added because one generic shell would mismatch detail, form, map,
and collection routes.

## Responsive collections

Flight Plans, Flight Logs, Admin Users, Drone Models, Restricted Zones, Safety Rules, and Audit Logs
use semantic tables from the `md` breakpoint and compact lists/cards below it. Tailwind display
utilities ensure only one representation is visible and exposed to assistive technology at a time.
Filters wrap into stable grids, action groups wrap, long identifiers break safely, and pagination
stacks on narrow screens.

## Verification

Run after a production build:

```text
pnpm verify:m13-landing-responsive
```

The verifier runs landing/auth/skeleton component tests, starts the production Next server on a free
local port, checks public and protected route responses plus 404 behavior, rejects prohibited landing
claims, verifies responsive source invariants, and always stops the child server.
