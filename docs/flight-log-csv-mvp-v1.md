# Flight Log CSV MVP v1

Schema version: `flight-log-csv-mvp-v1`.

Encoding is UTF-8 (optional BOM), comma-delimited RFC 4180 subset, LF or CRLF, and `.` decimal separator. Required headers are `timestamp`, `latitude`, `longitude`, `altitude_m`, and `battery_percent`. Optional headers are `speed_mps`, `horizontal_accuracy_m`, `vertical_accuracy_m`, `satellite_count`, `flight_mode`, and `is_flying`. Headers outside this exact v1 schema are rejected. Timestamps are RFC 3339 with timezone and must be strictly increasing. Units are decimal degrees, meters, percent, and optional m/s speed.

`POST /flight-logs/upload` accepts exactly one `file` part plus `flightPlanId`, `schemaVersion`, and optional `analysisId`, `title`, and `notes`. The boundary limits file size before buffering, validates ownership before object storage, and stores accepted originals privately with checksum metadata and `VALIDATED` source status. Accepted uploads create an `INCOMPLETE` `CSV_UPLOAD` Flight Log and retain the validation summary. The private processing queue then normalizes the telemetry; no result is confirmed or eligible for official evaluation until the user explicitly confirms it.

The configured `FLIGHT_LOG_CSV_MAX_FILE_BYTES` limit defaults to `1048576` bytes. The validator also bounds rows, columns, record/cell sizes, timestamps, duration, coordinates, altitude, battery percentage, speed, accuracy, and satellite counts. Invalid uploads create neither a Flight Log record nor an object.

`CSV_GPS_JUMP_SUSPECTED` is a deterministic validator warning, not an automatic failure. It keeps the log `INCOMPLETE` and requires explicit review before confirmation; it never changes a model or auto-selects a replacement route.

The protected Flight Log UI is available at `/flight-logs` and `/flight-logs/[id]`. It uses server-provided filters, lifecycle states, prediction metrics, and safe source metadata only. It never displays private object keys, bucket information, source URLs, or full checksums.

## Processing pipeline

The private `flight-log-processing` BullMQ queue runs `parse-normalize-flight-log` with a deterministic job ID based on Flight Log ID, processing revision, and processing version. The payload carries identifiers, schema/version, and correlation metadata only; it never contains CSV bytes, storage credentials, or prediction data.

Processing rereads the immutable object, verifies its stored SHA-256 checksum, reuses this CSV validator/normalizer contract, and stores versioned `flight_log_samples` rows plus a `flight_log_processing_runs` record. A completed run calculates total telemetry duration, Haversine distance, and battery start/end/consumption. It creates versioned distance, duration, battery-consumption, and battery-remaining metrics from the immutable prediction snapshot.

`percentage_error` is `null` when actual value is exactly zero; `absolute_error` remains available. Missing prediction values create `UNAVAILABLE` metrics rather than fabricated zeros. Completed processing keeps quality `INCOMPLETE` until the existing confirmation workflow is satisfied. Integrity, parse, stale-job, and invalid battery-series failures set quality `INVALID`; transient storage or persistence failures retain `INCOMPLETE` for retry.
