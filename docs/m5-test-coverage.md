# M5 Test Coverage

| Task | Acceptance behavior | Existing coverage | New coverage | Status |
| --- | --- | --- | --- | --- |
| M5.1 | Analysis, segment, finding and provider snapshot schema is constrained | Migration verifier and TypeORM entity checks | Migration metadata for retry attempts | Covered |
| M5.2 | Snapshot and canonical input hash remain immutable | `canonical-json.spec.ts`, M5 verifier | Retry creates a new immutable row | Covered |
| M5.3 | Redis-backed BullMQ queue and worker process lifecycle jobs | M5 verifier with real Redis and MySQL | Streaming verifier command reuses isolated queue setup | Covered |
| M5.4 | Submission validates auth, ownership and current input | M5 verifier HTTP submission cases | Read and stream endpoints enforce ownership | Covered |
| M5.5 | Duplicate normal submissions do not create duplicate work | M5 verifier sequential/concurrent idempotency cases | Explicit retry uses a separate retry identity | Covered |
| M5.6 | QUEUED, RUNNING, COMPLETED and FAILED transitions are monotonic | Lifecycle unit tests and M5 verifier | Lifecycle version is published after committed transitions | Covered |
| M5.7 | Safe analysis read, authenticated SSE and polling fallback | Web route editor and auth tests | `use-analysis-progress` merge/poll behavior; safe SSE payload contract | Covered |
| M5.8 | Failed retry preserves previous immutable attempt and restores plan state | State transition and M5 verifier failure compensation | Explicit immutable retry metadata and retry eligibility | Covered |

The runtime verifier uses a temporary MySQL database and the configured Redis instance, removes created BullMQ jobs and Redis keys, and drops the temporary database during cleanup. Provider, safety and report behavior remain outside M5.
