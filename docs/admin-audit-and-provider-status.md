# Admin Audit And Provider Status

## Audit read API

`GET /admin/audit`, `GET /admin/audit/options`, and `GET /admin/audit/:id` require an authenticated active ADMIN. Anonymous requests fail with `401`; non-admin requests fail with `403`. Read handlers are not sensitive mutations and do not create audit rows.

The list uses offset pagination (`page`, `pageSize`, maximum 100) and newest-first ordering. Server-side filters cover actor ID or identifier, action, entity type and ID, result, request ID, method/path, UTC date range, changed field, domain module, and bounded free-text search. List rows contain snapshot presence and byte-size summaries only; full snapshots are never included.

Detail returns the stored actor snapshot, request context, safe metadata, sanitized before/after snapshots, and a deterministic structural diff. Diff entries distinguish added, removed, and changed values, including nested objects, arrays, null, and absent values. Known entity types use allowlisted Admin detail routes; arbitrary snapshot URLs are never rendered as links.

## Snapshot safety

Write-time allowlisting and the 64 KiB rejection limit remain authoritative. The read layer additionally traverses nested objects and arrays and redacts sensitive keys or token, credential URL, authorization, and private-key shaped values. A security warning contains only the audit ID, never the raw value. Existing rows remain immutable and are not rewritten.

Current snapshots are rejected rather than truncated at write time. The API nevertheless exposes `isTruncated`, `originalSize`, and `storedSize` so future compatible records can be represented without fetching a raw payload elsewhere. Raw views in the Admin UI contain only sanitized bounded JSON. Audit export, deletion, retention automation, and SIEM integration are outside MVP scope. No retention policy is currently configured.

Request IDs deep-link back to the filtered list. Timestamp display is localized in the UI while the raw UTC value remains available in markup. Geometry and rule configuration stay in their write-time summaries and hashes; full imported geometry is not reconstructed.

## Provider status

`GET /admin/provider-status` reports safe status for the API, MySQL, Redis, the analysis BullMQ queue, the configured S3-compatible object-storage bucket, and latest available analysis-provider snapshots. It does not expose hosts, credentials, connection strings, object names, Redis keys, environment variables, or raw errors.

Statuses are `UP`, `DEGRADED`, `DOWN`, or `UNKNOWN`. Policy `admin-provider-status-v1` marks the queue degraded at 100 waiting jobs or 10 failed jobs. Stale or expired provider snapshots are degraded; absent status is unknown. A required dependency failure makes the overall status down. Checks use the existing health timeout and are cached for 10 seconds. `refresh=true` explicitly bypasses this cache.

The Admin overview renders text and icons as well as color, timestamps, safe messages, queue counts, and provider freshness. Refresh is manual; there is no aggressive polling. This endpoint is a basic operational view and does not replace external production monitoring or alerting.
