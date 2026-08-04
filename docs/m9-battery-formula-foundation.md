# M9 Battery Formula Foundation

`battery-formula-mvp-v1` is the immutable MVP battery-estimation formula. Its current coefficients and reserve-input policy are the frozen, versioned server-side constant `battery-factor-config-mvp-v2`; no environment variable changes the coefficients. Each result carries the formula version, factor config version and canonical config hash, input snapshot version, units, assumptions, missing-input policies, and applied factor breakdown.

The calculation accepts only an immutable analysis snapshot plus weather samples identified as belonging to the same analysis attempt. It never reads a live Battery, Drone, route, frontend weather value, or weather result from another route version. Payload is accepted only when an immutable input supplies both payload mass and its reference mass; the current MVP snapshot has no payload field, so normal production integration will report payload as unavailable rather than inventing a mass.

All internal consumption values are normalized fractions. Time is seconds, capacity is mAh, wind is m/s, temperature is degrees Celsius, payload is grams, and positive planned altitude gain is meters. The engine retains full JavaScript number precision during calculation and does not round individual factors. Presentation or persistence boundaries may format the returned fraction as a percent.

## Basis

Battery health must be finite and within 0 through 100. Zero is a real value, never a fallback to 100. Given nominal capacity `C` and health `H`, usable capacity is:

`usableCapacityMah = C * H / 100`

Given nominal flight time `T` in minutes, usable flight-time basis is:

`usableFlightTimeSeconds = T * 60 * H / 100`

The engine uses the immutable nominal flight-time basis only once. It does not combine the pre-existing effective fields with a second health penalty. When a positive nominal flight-time basis is unavailable, the result is `UNAVAILABLE`; it does not infer a power model from mAh alone.

Base consumption is:

`baseConsumption = totalMissionSeconds / usableFlightTimeSeconds`

`totalMissionSeconds` includes travel, hover, and Return Home duration from the immutable route calculation. No reserve is included in M9.1-M9.4. Values above 1 (100%) remain intact because a later task uses the real over-consumption amount; they are not clamped.

## Factors and Scenarios

The formula composes wind, temperature, payload, and climb multipliers multiplicatively. Every factor exposes lower, expected, and upper multipliers, status, source inputs, reason codes, and assumptions. Every factor and combined multiplier is capped with the diagnostic `FACTOR_CAP_APPLIED`; a cap is never silent.

Wind expected value uses duration-weighted sustained wind. Its upper value uses worst sustained wind plus gust uncertainty. Missing weather is not interpreted as zero wind: expected stays neutral and the upper band widens. Partial and stale samples add further upper-band uncertainty.

Temperature is a versioned MVP battery-efficiency heuristic. It uses duration-weighted route temperature for expected consumption and the greatest cold or hot departure from the neutral 15-25 C band for upper consumption. It is not a battery chemistry model, manufacturer operating-range check, or temperature blocker.

Known payload uses a bounded linear mass/reference-payload ratio. Unknown payload remains unavailable, has neutral lower/expected impact, and widens only the upper band. The engine does not default unknown payload to a real zero payload.

Climb uses only positive planned altitude deltas from outbound and Return Home route segments. It can add a bounded climb-rate component when segment duration is positive. Terrain elevation change is not substituted for planned climb, and descent is not treated as regenerative energy.

For each scenario:

`consumption = baseConsumption * combinedScenarioMultiplier`

The engine verifies `lower <= expected <= upper`, rejects negative or non-finite numeric results, returns normalized fraction and percent, and returns consumed mAh only when a usable capacity basis exists. The upper estimate is conservative, but not a guaranteed worst case.

## M9.5-M9.8 Output Contract

Remaining battery is distributed across an immutable route-calculation snapshot. Travel consumption is weighted by segment duration, waypoint hover consumption is represented by a separate `WAYPOINT_HOVER_COMPLETE` event, and Return Home is represented by `RETURN_HOME_START` and `RETURN_HOME_COMPLETE`. The engine returns remaining fraction, percent, and nullable mAh values; the persisted timeline stores the source fraction and nullable mAh values without redundant percent columns. Values below zero are retained so capacity violations remain observable; the estimator never clamps them.

Reserve is versioned by `battery-reserve-policy-mvp-v2`. The system default remains 20 percent, and the configured recommended/default band remains 20 through 25 percent. A Flight Plan stores the user's threshold as a percentage from 0 through 100 with at most two decimal places; the snapshot and estimator preserve that value without converting it to a ratio until the comparison boundary. This is an MVP planning input, not a legal or manufacturer guarantee. A result passes when the final upper remaining value is greater than or equal to the saved threshold. Values outside 0 through 100 fail validation instead of reaching the worker or silently falling back.

The engine emits deterministic blocker codes `BATTERY_UPPER_CONSUMPTION_EXCEEDS_CAPACITY` and `BATTERY_RETURN_RESERVE_NOT_MET`, with timeline keys and source metadata. Blockers are persisted with the immutable analysis output and do not mutate Flight Plan READY state. Factor breakdown is stored with formula/config versions, and confidence uses `battery-confidence-mvp-v1` with a score, level, component values, and reason codes. Confidence is an estimate-quality signal, not a safety probability, certification, or guarantee of flight time or battery outcome.

The analysis output is written once per analysis attempt. The summary and timeline use relational tables, and retrying persistence is idempotent. `GET /analyses/:id/battery` returns only an owner-authorized summary, timeline, findings, and route freshness metadata; cross-owner access is indistinguishable from a missing analysis.

## Limitations and Deferred Work

This is an MVP estimation model, not an electrochemical simulation, a guarantee of flight duration, or a substitute for manufacturer flight tests. Manufacturer data and actual aircraft, battery, payload, weather, and operating conditions can differ from the model inputs and result. Battery timeline presentation and tooltip UI remain deferred to M9.9. The broader battery test matrix remains deferred to M9.10. Safety Rule Engine and Safety Score integration remain deferred to M10.
