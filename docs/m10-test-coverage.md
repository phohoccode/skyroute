# M10 Test Coverage

This document records the automated verification available for the MVP safety-rule milestone.

| Task | Automated coverage |
| --- | --- |
| M10.1 | Safety-rule seed verification and schema migration checks. |
| M10.2 | Hard-rule evaluator unit tests and `verify:m10-hard-rules`. |
| M10.3 | Safety scoring policy unit tests and `verify:m10-scoring`. |
| M10.4 | Finding normalizer unit tests. |
| M10.5-M10.10 | Analysis lifecycle, eligibility, report, and state-transition unit tests. |
| M10.11 | HTTP E2E coverage in `apps/api/test/m10-ready-report.e2e.spec.ts`. |

## M10.11 Scenarios

The M10.11 HTTP E2E suite starts a Nest application with the production flight-plan
controller, access-token guard, ownership checks, report service, ready-eligibility
service, error envelope, correlation ID middleware, and state-transition service.

It verifies the following behavior:

- A fresh analysis with high score and confidence but a blocking finding cannot move a
  plan to `READY`; the response uses the standard error envelope and preserves READY
  provenance.
- The report remains readable, exposes the blocked status, normalized finding
  `reasonCode`, source metadata, and `readyEligibility.eligible: false`.
- A historical analysis remains readable after route or input changes, but cannot be
  used to mark the plan `READY`.
- A clean, current analysis can transition once to `READY`; concurrent duplicate
  requests are idempotent and retain the same provenance.
- A different owner cannot read the report or submit the READY action for another
  user's plan.

Run the focused suite with:

```text
pnpm verify:m10-complete
```

## Runtime Boundary

The E2E suite uses an isolated in-process repository fixture so it does not modify a
developer database or infrastructure volumes. It exercises the HTTP boundary and
production authorization, eligibility, report, and transition code, but it does not
start MySQL, Redis, BullMQ, external provider adapters, or a browser harness.

Browser E2E and a fully isolated MySQL/Redis/BullMQ provider-worker runtime verifier
are not currently configured in this repository. Those checks must be added as a
separate test-infrastructure task before they can be claimed as verified.
