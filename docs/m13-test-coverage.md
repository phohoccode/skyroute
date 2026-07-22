# M13 Test Coverage

## Automated coverage

| Area | Coverage |
| --- | --- |
| Landing content | Brand heading, capabilities, workflow, metadata, visible disclaimer, prohibited claims |
| Auth CTAs | Loading reservation, anonymous login/register, authenticated dashboard, Admin destination |
| Skeletons | Accessible status, no focusable controls, reduced motion, reserved map height |
| Responsive lists | Desktop table headers, mobile list hooks, filters, pagination, lifecycle/action regressions |
| Data loading | Initial skeletons, error/retry, empty states, existing mutation and refetch behavior |
| Production smoke | `/`, auth routes, representative workspace/Admin routes, unknown-route 404 |

Existing feature tests continue to cover loading, empty, error, retry, filters, mutations, access
boundaries, and query invalidation. M13 adds focused tests rather than duplicating those contracts.

## Manual responsive matrix

Review the production build at 360x800, 768x1024, 1280x800, and 1440x900. Confirm the hero leaves
the following section visible, header actions do not overflow, tables switch to cards below `md`,
maps keep their reserved height, long values wrap, dialogs remain reachable, and keyboard focus is
visible. Repeat with reduced motion enabled and with browser zoom at 200%.

Automated checks do not replace visual browser inspection of map canvas rendering or layout shift
measurements under real network throttling.
