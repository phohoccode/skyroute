# Migration Failure Runbook

## Trigger

Readiness component `MIGRATIONS` is `DOWN` with code `MIGRATIONS_PENDING`, or a deployment migration command fails.

## Diagnose

1. Keep the affected API instance out of ready traffic.
2. Run `pnpm migration:show` with the same database host, port, username, and database name as the API.
3. Review the first pending or failed migration and MySQL error.
4. Verify the migration file is present in the deployed build and the migrations table is readable.
5. Check backup and rollback procedures before any manual schema action.

## Recover

1. Apply the reviewed forward migration with `pnpm migration:run`.
2. Run `pnpm migration:show` and `pnpm migration:check`.
3. Confirm `/health/ready` returns `READY`.
4. Confirm the readiness alert resolves.

Do not reset the database, delete the migrations table, edit an applied migration, or drop user data as an incident shortcut.

