# M11 Test Coverage

This matrix records the MVP verification boundary for Flight Logs. It does not introduce automatic calibration or any M12 scope.

| Task | Coverage |
| --- | --- |
| M11.1-M11.2 | DTO validation, schema contracts, ownership-oriented service behavior, immutable prediction snapshot and quality governance policy tests. |
| M11.3 | RFC 4180 parsing, BOM/CRLF, headers, required columns, UTF-8/binary rejection, timestamp ordering/timezone, numeric/range checks, row/column mismatch, formula rejection, file-size bound, and source metadata persistence tests. |
| M11.4-M11.5 | Owner-only upload, private storage metadata, no persisted log/object on rejected input, and cleanup when metadata persistence fails. |
| M11.6-M11.8 | Normalization, checksum verification, idempotent processing, deterministic job identity, actual summaries, metric persistence, zero-safe percentage status, quality eligibility, and queue reconciliation contracts. |
| M11.9 | Metric/display contract covers `UNDEFINED_PERCENTAGE` rather than an infinite percentage. |
| M11.10 | React list filters/pagination query contract, lifecycle presentation, detail metric rendering, source metadata redaction, governance copy, confirmation mutation, and protected app-shell route integration. |
| M11.11 | Invalid CSV cases, missing/invalid/decreasing timestamps, GPS anomaly warning, high-latitude/date-line distance finite check, route ordering, upload ownership/cleanup, quality/governance policy, queue worker behavior, and list/detail UI contract tests. |

## Runtime Verifier

`pnpm verify:m11-complete` runs the isolated Flight Log pipeline twice. Each run creates a temporary MySQL database, applies migrations, uploads a valid CSV to MinIO, starts a BullMQ worker using a unique Redis prefix, waits for processing, validates idempotency and persisted samples/metrics, rejects invalid and foreign-plan uploads, checks cleanup, then removes the temporary database and objects it created.

The repository has no browser E2E framework, so M11.10 browser coverage is component/API-contract level rather than a new browser automation dependency. Production browser behavior still requires deployment-environment smoke testing.
