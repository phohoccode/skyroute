# M14 Runtime Resilience and Observability

## Scope

This document covers M14.6, M14.10, and M14.11. It does not cover M14.8 or M14.9.

## Provider policy

| Provider operation | Attempt timeout | Retry classification | Cancellation |
| --- | --- | --- | --- |
| Open-Meteo weather forecast | `WEATHER_REQUEST_TIMEOUT_MS` | Retry timeout, network failure, `429`, and `5xx`; do not retry invalid input, invalid response, unsupported forecast, or configuration errors | HTTP abort signal propagates through every attempt and retry delay |
| Open-Meteo elevation | `ELEVATION_REQUEST_TIMEOUT_MS` | Retry timeout, network failure, `429`, and `5xx`; do not retry invalid input, invalid response, missing data, or configuration errors | HTTP abort signal propagates through every attempt and retry delay |
| Malware scanner | `FLIGHT_LOG_SCAN_TIMEOUT_MS` | The scanner call is retried by its BullMQ job because the source stream must be reopened safely | Worker timeout and queue attempt limit |
| Object storage health probe | `HEALTH_CHECK_TIMEOUT_MS` | One bounded, read-only probe per readiness check | Probe timeout destroys the temporary client |

Provider attempts use exponential backoff with jitter in the `0.75-1.25` range. `Retry-After` is honored when present, subject to the total retry budget. The shared policy is configured by `PROVIDER_MAX_ATTEMPTS`, `PROVIDER_RETRY_BASE_DELAY_MS`, `PROVIDER_RETRY_MAX_DELAY_MS`, and `PROVIDER_TOTAL_BUDGET_MS`.

## Queue policy

| Queue | Idempotency identity | Terminal state | Retry policy |
| --- | --- | --- | --- |
| `flight-analysis` | persisted analysis `jobId` and immutable input hash | analysis `FAILED` | configurable attempts, exponential jitter, worker timeout |
| `flight-log-malware-scan` | source file ID and source SHA-256 | source `SCAN_FAILED` | scan attempts, exponential jitter, scanner timeout |
| `flight-log-processing` | flight log ID, revision, and processing version | processing run `FAILED` | configurable attempts, exponential jitter, worker timeout |

Workers re-read and lock current domain state. Duplicate jobs that find a completed or terminal state are no-ops. Retryable failures do not write a terminal business state until the final attempt.

Completed and failed BullMQ history is bounded by `JOB_RETENTION_COMPLETED_COUNT` and `JOB_RETENTION_FAILED_COUNT`.

## Dead-letter handling

Terminal failures create one item in `skyroute-dead-letter`. Its deterministic ID is the SHA-256 of the source queue and source job ID. The payload contains only queue name, job name, source job ID, correlation ID, safe error code, failure time, and replayability. It never stores the original job payload, credentials, files, or tokens.

Replay is domain-controlled:

- Analysis recovery uses the existing owner-safe analysis retry action, which reloads current plan and analysis state and creates a valid retry job.
- Flight-log scan recovery requires the source file to remain quarantined and valid before the scan queue can enqueue it.
- Flight-log processing recovery reloads the processing run, trusted source, revision, and checksum before enqueue.

Do not copy a DLQ payload into BullMQ manually. After a domain retry succeeds and current state is verified, remove the corresponding DLQ item through the operational service and confirm the queue-specific alert resolves.

## Correlation

`x-correlation-id` is validated at the HTTP boundary and stored in `AsyncLocalStorage`. Queue payloads carry that ID. Workers enter a fresh correlation context before processing, and provider calls execute inside that context. Generated worker fallback IDs do not contain user data.

Structured logs may include correlation ID, queue name, job ID, attempt, safe error code, and duration. They must not include passwords, access or refresh tokens, object-storage credentials, raw CSV content, or raw provider payloads.

## Metrics

Metrics are held in a bounded in-process registry and exposed only through `GET /admin/operations`.

| Area | Metrics |
| --- | --- |
| API | request count, duration, in-flight requests, rate-limited requests, unexpected errors |
| Provider | request count, duration, retries, terminal result |
| Job | enqueued, started, completed, retried, failed, dead-lettered, idempotent no-op, duration |
| Queue | waiting, active, delayed, completed, failed gauges |
| Cache | weather cache read/write/stale-read hit, miss, success, and error |
| Health | readiness and dependency status gauges |

Allowed labels are low-cardinality route templates, HTTP method/status class, provider/operation, queue/job name, result code, cache domain, and error category. User IDs, entity IDs, request IDs, job IDs, email addresses, secrets, and tokens are rejected as metric labels.

Metrics, error groups, and alerts are process-local in the MVP. A multi-instance deployment needs an external metrics and error aggregation backend.

## Health and alerts

- `GET /health/live` reports only process liveness and does not call dependencies.
- `GET /health/ready` checks MySQL, pending TypeORM migrations, Redis, BullMQ, object storage, and a real malware-scanner PING/VERSION response.
- `GET /health` remains the backward-compatible MySQL and Redis summary.

Readiness probes are read-only. A required `DOWN` or `UNKNOWN` component returns HTTP `503`.

Queue backlog alerts use `OPERATIONS_QUEUE_BACKLOG_WARNING` and `OPERATIONS_QUEUE_BACKLOG_CRITICAL`. Provider retry exhaustion, DLQ creation, dependency outage, and pending migration create deduplicated operational alerts with a runbook key. Recovery resolves the active alert.

## Admin operations

`GET /admin/operations` is protected by the backend `ADMIN` role. It returns readiness, provider status, queue counts, DLQ summaries, bounded metrics, deduplicated runtime error groups, and alerts. `refresh=true` bypasses only the short provider-status cache.

The Admin page polls every 30 seconds while visible and supports an explicit refresh. It does not expose connection strings, provider payloads, credentials, or stack traces.
