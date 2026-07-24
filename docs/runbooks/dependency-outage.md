# Dependency Outage Runbook

## Trigger

A required readiness component such as MySQL, Redis, object storage, or the malware scanner is not `UP`.

## Diagnose

1. Check `/health/live` to distinguish process failure from dependency failure.
2. Inspect `/health/ready` and `/admin/operations` for the component code and last transition.
3. Verify service health and network reachability without printing connection credentials.
4. For object storage and scanner outages, confirm uploads remain quarantined and fail closed.

## Recover

1. Restore the dependency using its normal service procedure.
2. Confirm the read-only readiness probe succeeds.
3. Confirm queued work resumes without duplicate business effects.
4. Confirm the component alert resolves.

Do not reset volumes or purge queues during diagnosis.

