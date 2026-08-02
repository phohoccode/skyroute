# M14 Flight Log Upload Quarantine

## Purpose and threat model

CSV malware scanning is a security boundary before Flight Log parsing. It covers executables or archives renamed as CSV, polyglot-like binary input, malicious content detected by the configured scanner, scanner outage/timeout, replayed jobs, object tampering, path traversal, and premature parser access. It does not replace CSV schema, row, range, or formula-injection validation.

Formula-like cells remain a separate parser concern. Numeric telemetry accepts valid negative numbers but rejects arbitrary values beginning with `=`, `+`, `-`, or `@`. The application does not expose a raw-file preview or source-file download endpoint.

## Lifecycle and storage

Security scan state is independent from `INCOMPLETE`, `INVALID`, and `CONFIRMED` quality state:

```text
QUARANTINED -> SCAN_QUEUED -> SCANNING -> CLEAN
                                      |-> INFECTED
                                      |-> SCAN_FAILED
```

Objects use server-generated private keys:

```text
quarantine/<owner>/<flight-log>/<upload-id>/flight-log.csv
trusted/<owner>/<flight-log>/<upload-id>/flight-log.csv
rejected/<owner>/<flight-log>/<upload-id>/flight-log.csv
```

Upload performs authentication, ownership and distributed rate-limit checks before storage. It then checks size, extension, MIME and bounded content signatures, calculates SHA-256 during storage, persists quarantine metadata and provenance, enqueues one deterministic scan job, and returns `202 Accepted`. It does not parse CSV synchronously.

The scanner worker locks the source row, verifies the expected key hash and SHA-256, and scans a bounded stream. CLEAN objects are copied to a deterministic trusted key and verified by size/hash before the DB records promotion. Only then may the idempotent M11 processing queue read `trustedObjectKey`. INFECTED objects move to rejected storage and never produce a processing run. Scanner error, timeout, unsupported verdict, stream failure, or integrity mismatch fails closed.

## Scanner providers

`MalwareScanner` returns only bounded fields: verdict, provider, engine/signature version, safe reason/threat code, duration and a stable result hash.

- `CLAMAV` uses the clamd network `INSTREAM` protocol. Node does not install an antivirus engine.
- `DETERMINISTIC_TEST` is for tests and controlled verifiers only. Normal text is CLEAN; controlled markers exercise infected, timeout and error branches. It is not live antivirus.
- Production environment validation requires `CLAMAV`; it cannot silently select the deterministic adapter or a no-op scanner.

Configuration:

```env
FLIGHT_LOG_MALWARE_SCANNER_MODE=CLAMAV
FLIGHT_LOG_SCAN_HOST=127.0.0.1
FLIGHT_LOG_SCAN_PORT=3310
FLIGHT_LOG_SCAN_CONNECTION_TIMEOUT_MS=2000
FLIGHT_LOG_SCAN_TIMEOUT_MS=10000
FLIGHT_LOG_SCAN_HEALTH_TIMEOUT_MS=2000
FLIGHT_LOG_SCAN_HEALTH_CACHE_TTL_SECONDS=10
FLIGHT_LOG_SCAN_MAX_STREAM_BYTES=5242880
FLIGHT_LOG_SCAN_MAX_ATTEMPTS=3
FLIGHT_LOG_SCAN_BACKOFF_MS=2000
FLIGHT_LOG_SCAN_WORKER_ENABLED=true
FLIGHT_LOG_SCAN_WORKER_CONCURRENCY=1
FLIGHT_LOG_SCAN_INFECTED_RETENTION_SECONDS=604800
FLIGHT_LOG_SCAN_FAILED_RETENTION_SECONDS=259200
FLIGHT_LOG_SCAN_CLEANUP_INTERVAL_SECONDS=3600
FLIGHT_LOG_SCAN_CLEANUP_BATCH_SIZE=100
```

Scanner outage does not stop API liveness, but readiness becomes `NOT_READY`. Uploads stay quarantined and the Admin provider-status view reports a real PING/VERSION health result without exposing host details.

## Retry, idempotency and recovery

The BullMQ job ID contains source ID, contract version and a source-hash prefix. Redis receives IDs/hashes only, never file bytes, object credentials, passwords or tokens. Scan errors use bounded exponential backoff. INFECTED is terminal and is not retried. A final failure remains quarantined until retention cleanup; users recover by uploading a new file.

MySQL and object storage are not one transaction:

- A copied trusted object with a failed DB update is found again through its deterministic key and safely overwritten/verified.
- CLEAN persisted before parse enqueue remains CLEAN; a retried scan job detects CLEAN and retries only the idempotent processing enqueue.
- Quarantine deletion after promotion is best-effort and is retried by bounded cleanup.
- Cleanup never deletes `trustedObjectKey`; it deletes clean quarantine copies immediately and expired infected/failed objects in bounded batches.

## Provenance, API and legacy files

`flight_log_security_events` is append-only security provenance with explicit USER or SYSTEM actor. Events record quarantined upload, clean verdict, promotion, infected verdict and terminal failure. Summaries contain IDs, hashes, bounded metadata and timestamps only. Structured logs use object-key hashes and never include CSV bytes, full object paths, scanner raw output or credentials.

List/detail APIs expose safe scan status, assurance, timestamps, reason code, parser-started flag and retry availability. The web distinguishes live antivirus, test scanner, legacy trust and unavailable states. It polls only while quarantine/queue/scan is active and stops for terminal states.

Migration `1784548000000` preserves historical M11 uploads as `LEGACY_TRUSTED` with reason `LEGACY_M11_TRUSTED`. This explicitly means not scanned by the M14 pipeline; historical rows are not mislabeled CLEAN.

## Verification and residual risk

`pnpm verify:m14-upload-quarantine` keeps the deterministic regression flow. The opt-in `pnpm verify:clamav-integration` flow accepts an EICAR payload only through local environment, then verifies live clean, infected and daemon-unavailable paths with temporary MySQL databases and Redis queue prefixes. See `docs/flight-log-malware-scanning.md`.

Residual risks include antivirus false positives/negatives, signature freshness managed outside this application, and no archive extraction because ZIP uploads are rejected. M14.6 and M14.11 may deepen dead-letter, metrics, readiness and runbook behavior without weakening this fail-closed boundary.
