# M13 Dashboard and navigation

## Scope

M13.1 and M13.2 add the authenticated workspace dashboard and role-aware navigation. Error pages,
the landing page, and the application-wide skeleton audit remain deferred to M13.3-M13.5.

## Dashboard API

`GET /dashboard` is authenticated and derives ownership exclusively from the access-token
principal. It does not accept `ownerId`. `USER` and `ADMIN` receive only their own workspace data;
the global administration dashboard remains `/admin`.

The response contains:

- safe current-user identity;
- up to eight non-archived plans ordered by `updatedAt DESC, id DESC`;
- the latest analysis attempt for each returned plan;
- aggregate active drone and battery counts;
- up to four recently updated active drones;
- typed quick-action availability;
- bounded alerts and the policy version;
- the server generation timestamp.

It deliberately excludes waypoints, route geometry, input snapshots, provider payloads, tokens,
credentials, and archived resources. Plan and analysis lookups are bounded and grouped; dashboard
loading does not issue a query per plan.

## Alert policy

The source of truth is `dashboard-alert.policy.ts`, version `dashboard-alert-policy-v1`.

| Policy | Value | Meaning |
| --- | ---: | --- |
| Recent plans | 8 | Maximum plans returned |
| Recent drones | 4 | Maximum drone overview cards |
| Alerts | 16 | Maximum alerts returned |
| Battery warning | below 70% | Dashboard maintenance warning only |
| Upcoming window | 24 hours | Operational reminder window |
| Urgent window | 2 hours | Higher-priority operational reminder |

Alerts use `INFO`, `WARNING`, or `BLOCKING` text in addition to icons and color. Supported codes are
missing drone/battery prerequisites, low battery health, draft plan, failed analysis, stale route
input, stale/expired provider data, blocking findings, upcoming non-ready plan, and historical rule
provenance. A historical policy version is informational: it does not invalidate or rewrite a
historical report. Dashboard urgency windows are UX reminders, not legal or safety thresholds.

## Quick actions and refresh

Create-plan is disabled until the account has an active drone and active battery. New users are sent
to `/drones`; existing draft plans expose a continue action. The dashboard query has a 30-second
stale time, may refetch on focus, supports manual refresh, and does not poll continuously.

Flight-plan, analysis, READY, drone, and battery mutations invalidate only the dashboard query in
addition to their feature query. Session invalidation and logout remove all protected queries while
retaining keys explicitly namespaced as `public`.

## Navigation registry

`apps/web/src/features/navigation/navigation.ts` is the single typed registry used by workspace and
Admin shells.

| Classification | Routes represented in primary navigation |
| --- | --- |
| Anonymous | `/login`, `/register` |
| Workspace | `/dashboard`, `/flight-plans`, `/drones`, `/flight-logs` |
| Account | `/settings/security` |
| ADMIN | `/admin`, `/admin/users`, `/admin/drone-models`, `/admin/restricted-zones`, `/admin/safety-rules`, `/admin/audit` |

Dynamic detail routes are matched through their parent prefix and are not separate menu entries.
`/dashboard` and `/admin` use exact matching so they do not remain active on unrelated routes.

Both shells provide navigation landmarks, `aria-current`, a skip link, visible focus, an accessible
mobile dialog, Escape handling, focus restoration, safe identity text, and logout. Protected layouts
still use `ProtectedRoute`; Admin layouts additionally use `RoleBoundary`. Menu visibility is not a
replacement for backend authorization.

## Authentication transitions and returnTo

Protected content is withheld while authentication is loading. Locked or archived responses clear
tokens, identity, and protected query data. A role that no longer satisfies an Admin boundary is
redirected to `/dashboard` without rendering Admin content.

`returnTo` accepts only same-origin absolute paths, rejects protocol-relative/external values,
fragments, token-like query keys, and overlong values. A `USER` cannot return to `/admin`; invalid
targets fall back to `/dashboard`.

## Coverage and verifier

| Acceptance area | Automated evidence |
| --- | --- |
| Alert policy, action mapping, stale semantics | `apps/api/test/dashboard-alert.policy.spec.ts` |
| Principal-derived controller contract | `apps/api/test/dashboard.controller.spec.ts` |
| Dashboard loading/empty/error/refresh/content/accessibility | `apps/web/test/dashboard-page.spec.tsx` |
| Registry, role visibility, active matching, direct-route protection | `apps/web/test/navigation-and-boundaries.spec.tsx` |
| Mobile navigation, logout, identity | `apps/web/test/app-shell.spec.tsx` |
| Safe return target | `apps/web/test/login-form.spec.tsx` |
| Locked/archived session cleanup | `apps/web/test/auth-provider.spec.tsx` |
| Protected query cleanup | `apps/web/test/query-provider.spec.tsx` |
| MySQL/Nest ownership, bounds, alerts, auth states, cleanup | `pnpm verify:m13-dashboard-navigation` |

The verifier creates a fresh MySQL database, runs migrations, starts the real Nest API, verifies two
users and one Admin remain ownership-isolated, exercises stale/failed/blocking/provider/upcoming
alerts, confirms locked/archived rejection, removes its Redis rate-limit keys, and drops the database
in `finally`.

## Limitations

- No alert dismissal persistence or notification center is included.
- No cross-user business metrics are exposed to Admins.
- Provider freshness is based on snapshots attached to the latest returned analysis.
- Browser automation is optional for this batch; component tests and production build remain the
  fallback when a browser harness is unavailable.
