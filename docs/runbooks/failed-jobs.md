# Failed Jobs and DLQ Runbook

## Trigger

`DLQ_<queue>`, `QUEUE_DOWN_<queue>`, or `QUEUE_BACKLOG_<queue>` is active.

## Diagnose

1. Open `/admin/operations` and record queue counts, DLQ item ID, source job ID, safe error code, and correlation ID.
2. Check the current domain entity and terminal status in MySQL.
3. Determine whether the error is retryable and whether its dependency has recovered.
4. Confirm the source revision, checksum, owner, and lifecycle state still match.

## Recover

1. Use the domain retry action; never submit the raw DLQ payload.
2. Analysis: use the existing analysis retry endpoint after validating current plan state.
3. Malware scan: enqueue only while the source remains quarantined, checksum-valid, and below the attempt policy.
4. Flight-log processing: enqueue only from a trusted clean source at the current processing revision.
5. Confirm the new/current job completes and exact business row counts remain unchanged except for intended output.
6. Remove the recovered DLQ item through the operational service.
7. Confirm the DLQ alert resolves when no item remains for that queue.

## Backlog

1. Check worker health and dependency latency before changing concurrency.
2. Confirm jobs are progressing and not repeatedly stalled.
3. Scale concurrency only within configured bounds and database/provider capacity.
4. Do not purge failed or waiting jobs until their domain state and audit needs are understood.

