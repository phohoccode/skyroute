# M13.3 Error Pages

## Error taxonomy

The web application normalizes critical-load failures into these typed categories:

- `UNAUTHENTICATED`: HTTP 401. The existing auth provider refreshes or clears the session and protected routes send the user to login with a safe internal `returnTo`.
- `FORBIDDEN`: HTTP 403 for an authenticated principal without permission.
- `NOT_FOUND`: HTTP 404, including ownership-hidden resources.
- `CONFLICT`: HTTP 409. Domain conflicts remain in the page or form when the page is still usable.
- `VALIDATION`: HTTP 400 or 422. Validation remains next to the affected form or action.
- `NETWORK`: transport failures without an HTTP response.
- `SERVER`: HTTP 429 and 5xx responses.
- `UNKNOWN`: failures that do not match a trusted API status.

UI copy never comes from raw backend messages. The normalized result retains only the status, application error code, retry guidance, and a sanitized correlation ID.

## Authentication and permission behavior

Anonymous access to a protected route remains a 401/login flow; it is not presented as a 403. `ProtectedRoute` preserves only the existing safe internal `returnTo` behavior.

An authenticated user with the wrong role is blocked before the Admin shell or Admin content renders. `RoleBoundary` redirects to `/forbidden`, which renders inside the healthy workspace shell. The page shows role-appropriate workspace actions without exposing the expected role or authorization policy. Locked, archived, and invalid sessions continue through the auth provider's cache-clearing and login/session-expired flow.

## Not found behavior

`app/not-found.tsx` handles unknown routes. Its actions adapt to the current session: anonymous users can go home or sign in, while authenticated users can return to the dashboard and Flight Plans.

Client React Query detail pages render the shared `NotFoundState` when the API returns 404. This applies to Flight Plans, reports, Flight Logs, Admin users, Drone Models, Restricted Zones, Safety Rules, and Audit events. Workspace and Admin contexts select different safe navigation actions. A deterministic 404 is not retried and does not reveal whether a resource exists under another owner.

Route-group `not-found.tsx` files are intentionally not duplicated. Next route groups share URL space, while client-fetched resources need error classification after hydration. The contextual shared state provides consistent behavior without competing not-found files.

## Route and global errors

The root, workspace, and Admin `error.tsx` boundaries use `reset()` for an explicit retry and preserve the nearest healthy App Router layout. They provide Back and safe Home/Dashboard actions. The UI does not render `error.message`, `error.stack`, causes, payloads, or component stacks.

`app/global-error.tsx` owns its `<html>` and `<body>` and does not import auth, React Query, a shell, or a router. It offers the boundary reset action and a plain home link so it remains usable if application providers fail.

## References and logging

API correlation IDs and Next digests may be shown as support references after trimming, character allowlisting, and length limiting. Missing or fully invalid references are omitted.

Client boundary logging contains only a category, pathname, status when available, and sanitized reference. It does not include raw messages, stacks, tokens, credentials, request bodies, form values, geometry, or configuration snapshots. No external monitoring dependency was added.

## Retry policy

- React Query `refetch()` is available for network, server, and unexpected critical-load failures.
- Route boundaries call `reset()`.
- 401 uses the auth/session flow.
- 403 and deterministic 404 never show Retry.
- 409 and validation failures are not retried automatically and remain domain-level errors when the page can continue.
- Network, server, and unknown query failures receive at most two retries; no automatic retry loop is created.

Back uses browser history when available and otherwise replaces the route with a safe internal fallback.

## Test and runtime coverage

Frontend tests cover typed normalization, retry rules, role-aware 403 actions, anonymous/authenticated 404 actions, contextual resource 404s, ownership-hidden output, route reset, global HTML/body contract, safe references, focus, heading semantics, compact/full layout, long text wrapping, and absence of raw errors.

`pnpm verify:m13-error-pages` builds the workspace, migrates an isolated temporary MySQL database, starts the Nest API and Next production server, and verifies:

- anonymous protected API access returns 401;
- a USER calling an Admin API returns 403;
- an ADMIN requesting a missing detail receives 404;
- a foreign-owned Flight Plan remains a safe 404;
- an unknown web route returns 404-compatible output;
- `/forbidden`, workspace, and Admin route smoke requests complete;
- responses do not contain fixture stack, token, password, or ownership details;
- temporary database and rate-limit data are removed in `finally`.

No browser automation dependency exists in the repository, so visual browser verification is not claimed. Component accessibility/responsive behavior, production HTTP smoke, production build, and runtime API policy are covered without adding Playwright or Cypress.
