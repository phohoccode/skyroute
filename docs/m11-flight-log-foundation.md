# M11 Flight Log Foundation

M11.1 and M11.2 add the manual flight-log aggregate only.

- `FlightLog` records owner-scoped actual-flight summaries linked to a Flight Plan.
- `PredictionMetric` and its stable metric/status enums are schema-only in this batch.
- A referenced completed analysis is captured as an immutable prediction-reference snapshot.
- A missing analysis does not silently select the latest analysis. The service uses READY provenance when available; otherwise the log remains `INCOMPLETE`.
- Manual logs start `INCOMPLETE`; `POST /flight-logs/:id/confirm` is the only path to `CONFIRMED` and requires prediction, duration, distance, and battery start/end data.
- `POST /flight-logs/:id/mark-invalid` preserves source data and records an allowlisted user reason.
- M11.3-M11.5 add private source-file storage and CSV upload validation only. CSV uploads remain `INCOMPLETE` with no actual-flight summary or prediction metric calculation.
- M11.6-M11.8 add deterministic post-upload processing, versioned normalized telemetry, actual-flight summaries, and immutable predicted-versus-actual metrics. No Flight Log result is used for automatic model calibration.
- M11.10 adds protected `/flight-logs` list/detail routes. The list has server-side search, source, processing, quality, and pagination controls; detail presents server-calculated predicted-versus-actual metrics, safe source metadata, processing state, and explicit confirmation or invalidation actions.
- M11.11 adds validation, queue/worker, ownership, quality-state, and UI contract coverage. The runtime verifier uses a temporary MySQL database, MinIO objects, and a unique Redis/BullMQ prefix on every run and cleans its database and temporary objects afterward.

## Governance

Flight log data is not an automatic calibration signal for battery, weather, terrain, or safety models. `isEligibleForAutomaticModelCalibration` is intentionally always false; any future calibration workflow requires a separately approved task and explicit governance design.
