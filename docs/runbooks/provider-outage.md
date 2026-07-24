# Provider Outage Runbook

## Trigger

Alert code starts with `PROVIDER_` and ends with `_OUTAGE`, or provider request failures remain elevated after retries.

## Diagnose

1. Record the alert code, provider, operation, first/last seen time, and correlation IDs.
2. Check `/admin/operations` for provider result metrics and recent error groups.
3. Confirm SkyRoute API readiness. A provider outage should not make liveness fail.
4. Check the provider's official status channel and network egress from the API environment.
5. Verify timeout and retry environment values without printing credentials.

## Mitigate

1. Allow bounded retries and existing stale-cache behavior to operate.
2. Do not increase attempts or timeout without checking the total request budget and queue concurrency.
3. Do not replace provider URLs with unreviewed endpoints.
4. For queued analyses, leave current jobs retryable unless the provider response is terminal.

## Recover

1. Confirm a provider request succeeds and the alert changes to `RESOLVED`.
2. Retry eligible failed analyses through the domain retry action.
3. Confirm no duplicate analysis or finding rows were created.
4. Record the incident window and affected operations.

