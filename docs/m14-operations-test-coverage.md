# M14 Operations Test Coverage

## Automated coverage

- Provider transient retry, terminal classification, timeout, caller cancellation, and retry metrics.
- BullMQ exponential jitter bounds and deterministic delay.
- Deterministic DLQ identity, duplicate suppression, metric, error group, and alert creation.
- Metric label allowlist and rejection of high-cardinality entity IDs.
- Runtime error deduplication and alert open/resolve transitions.
- HTTP metric route normalization.
- Liveness independence and migration-aware readiness.
- Admin operations aggregation and queue backlog alerts.
- Admin operations UI status, queue table, empty alerts, and forced refresh.
- Existing analysis, flight-log scan, and flight-log processing idempotency regression suites.

## Validation commands

```text
pnpm format
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm test:ci
pnpm build
pnpm verify:m14-operations
pnpm migration:show
pnpm migration:check
git diff --check
```

The operations verifier must run twice against isolated Redis queue prefixes and temporary records. It verifies liveness/readiness, provider retry and terminal behavior, deterministic DLQ insertion, alert/error visibility, Admin authorization, metric labels, and cleanup.

## Runtime limitations

- Metrics, error groups, and alert state reset when an API process restarts.
- The MVP Admin view is operational visibility, not a replacement for external monitoring and paging.
- Provider outage simulation uses a controlled local operation and does not change production provider endpoints.
- Generic raw-payload replay is intentionally unsupported. Recovery must use a domain retry path that reloads current state.

