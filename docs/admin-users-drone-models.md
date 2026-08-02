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

### Bulk draft creation

`POST /admin/drone-models/bulk-drafts` accepts a strict `{ items: [...] }` payload with 1-100 entries. Each entry reuses the single-draft schema and cannot set lifecycle, identity, ownership, timestamp or audit fields. The existing `POST /admin/drone-models` endpoint remains the only endpoint used by the manual form.

The bulk service normalizes identity strings, rejects duplicate `(manufacturer, modelName, version)` keys within the request, checks existing versions in one batch query and relies on the database unique constraint for concurrent requests. All drafts and one `DRONE_MODEL_DRAFT_CREATED` audit event per draft are persisted in the same transaction. Any validation, conflict, insert or audit failure rolls back the entire batch; partial success and bulk publish are not supported.

The Admin dialog validates a JSON array locally, shows a responsive preview and requires an explicit `Tạo N bản nháp` action before sending one bulk request. Editing the JSON invalidates the preview. Backend conflicts keep the JSON and preview available and identify affected entries by their one-based item number.

## Audit and verification

Every status or lifecycle mutation is decorated as an Admin-sensitive action and writes allowlisted before/after snapshots, changed fields, actor identity, request ID and action metadata in the same MySQL transaction as the domain change.

Run `pnpm verify:m12-admin-users-drone-models` to create a temporary MySQL database, run/revert/run the lifecycle migration, exercise lifecycle and concurrency behavior, force audit failures to verify rollback, and remove the temporary database in `finally`. The verifier never uses or resets the development database.

The current scope does not provide role editing, hard deletion, password reset, bulk status changes or direct editing of published catalog versions.
