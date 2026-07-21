# Admin And Audit Foundation

## Scope

M12.1, M12.2, and M12.8 provide an append-only audit foundation and an Admin-only shell. They do not implement user-status management, catalog mutations, zone editing, safety-rule publishing, audit browsing, provider status, or export.

## AuditLog

`audit_logs` is an InnoDB table with a `BIGINT UNSIGNED AUTO_INCREMENT` primary key. It stores the authenticated actor snapshot, a stable action code, target entity, allowlisted before/after snapshots, changed fields, correlation request ID, safe request method/path, result, failure code, metadata version, and UTC `created_at`.

Rows have no update/archive/delete API. MySQL triggers reject direct update and delete statements. The actor foreign key is `RESTRICT`; actor identity is always resolved from the authenticated server principal, never from request input.

## Snapshot Policy

Snapshots are constructed through `createAuditSnapshot`, not by serializing entities. The factory normalizes key order and dates, versions output as `v1`, rejects unsupported values, rejects sensitive key names, and enforces a 64 KiB limit. Prohibited keys include password, token, secret, API/access/private key, credential, authorization, and cookie variants. Geometry is represented by a hash and byte-size summary instead of raw coordinates.

## Audited Transactions

Future M12.3-M12.7 admin mutations must use `AuditLogService.executeRequired`. It executes the business mutation and `recordSuccess` through the same TypeORM transaction. A missing/invalid snapshot or audit insert failure rejects the transaction, so a successful sensitive mutation cannot commit without its audit row. Audit logging supplements structured application logs; it does not replace them.

`AuditAction` and `AuditEntityType` are stable catalogs. Future write endpoints must declare `@AdminSensitiveAction(...)` and use the audited transaction helper, or have an explicit architecture-tested exemption.

## Administration Permissions

`GET /admin/me` is an Admin-only backend foundation endpoint guarded by the existing access-token and role guards. The frontend `/admin` route group is guarded through the existing auth provider and `RoleBoundary`; this prevents protected content from rendering to a User, but backend authorization remains authoritative. The user workspace navigation is unchanged for User accounts; Admin accounts receive an Administration link.

The current routes are shell/placeholder routes only: `/admin`, `/admin/users`, `/admin/drone-models`, `/admin/restricted-zones`, `/admin/safety-rules`, and `/admin/audit`.
