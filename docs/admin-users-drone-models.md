# Admin Users and Drone Models

## User status lifecycle

- `ACTIVE` users can be locked or archived.
- `LOCKED` users can be unlocked or archived. Unlocking does not restore revoked sessions.
- `ARCHIVED` is terminal and preserves identity and audit history.
- Lock and archive revoke every active refresh-token session in the same audited transaction.
- Administrators cannot lock or archive themselves, and the backend prevents removal of the last active administrator.
- Mutations require `expectedUpdatedAt`; stale requests return a conflict instead of overwriting newer state.

The Admin UI is available at `/admin/users` and `/admin/users/[id]`. It supports server-side search, role/status filters, pagination, status confirmation with an allowlisted reason and bounded optional note, and safe domain-error messages. Password hashes, token values and raw audit snapshots are never returned or displayed.

## Drone Model lifecycle

- New catalog versions start as `DRAFT` and are excluded from the public model list.
- Only `DRAFT` specifications are editable.
- Publishing changes a draft to `ACTIVE` and records effective/published timestamps.
- `ACTIVE` and `ARCHIVED` specifications are read-only; changes require a new draft version.
- Archive is non-destructive. Archived versions are excluded from new public selections while existing `UserDrone` and Flight Plan references remain valid.
- Manufacturer, model name and version are unique. Mutations use `expectedUpdatedAt` for optimistic concurrency.

The Admin UI is available at `/admin/drone-models` and `/admin/drone-models/[id]`. It supports server-side filtering/pagination, draft creation/editing, publish, version creation and archive. Publish/archive invalidates only Admin catalog queries and the public `drone-models` query.

## Audit and verification

Every status or lifecycle mutation is decorated as an Admin-sensitive action and writes allowlisted before/after snapshots, changed fields, actor identity, request ID and action metadata in the same MySQL transaction as the domain change.

Run `pnpm verify:m12-admin-users-drone-models` to create a temporary MySQL database, run/revert/run the lifecycle migration, exercise lifecycle and concurrency behavior, force audit failures to verify rollback, and remove the temporary database in `finally`. The verifier never uses or resets the development database.

The current scope does not provide role editing, hard deletion, password reset, bulk status changes or direct editing of published catalog versions.
